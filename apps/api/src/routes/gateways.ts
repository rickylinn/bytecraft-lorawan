// M4 gateway routes. Every call runs as the signed-in user, so ChirpStack's
// GatewayAccess / GatewaysAccess rules decide who may do what (ADR 017).
// Gateways are addressed under their tenant; Bytecraft refuses a gateway
// that belongs to a different tenant than the path names (ADR 043).
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  Aggregation,
  ChirpStackError,
  ListGatewaysRequest_OrderBy,
} from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  Gateway,
  RequestOptions,
} from "@bytecraft/chirpstack-client";
import {
  gatewayCertificate,
  gatewayCreate,
  gatewayCreated,
  gatewayDutyCycle,
  gatewayId,
  gatewayListQuery,
  gatewayMetrics,
  gatewayMetricsQuery,
  gatewayPatch,
  uuid,
} from "@bytecraft/shared";
import type { GatewayLocation, GatewayMetricsRange } from "@bytecraft/shared";
import { AppError } from "../http/errors.ts";
import { toGatewayDetail, toGatewayList, toMetric } from "../mappers.ts";
import { conflict, findInPages } from "./support.ts";
import type { RouteContext } from "./support.ts";

const params = {
  tenant: z.object({ tenantId: uuid }).strict(),
  gateway: z.object({ tenantId: uuid, gatewayId }).strict(),
};

const ORDER = {
  name: ListGatewaysRequest_OrderBy.NAME,
  gatewayId: ListGatewaysRequest_OrderBy.GATEWAY_ID,
  lastSeenAt: ListGatewaysRequest_OrderBy.LAST_SEEN_AT,
} as const;

/** Bounded presets: each matches one ChirpStack aggregation (ADR 045). */
export const RANGES: Record<
  GatewayMetricsRange,
  {
    ms: number;
    aggregation: Aggregation;
    label: "hour" | "day" | "month";
  }
> = {
  "24h": { ms: 24 * 3_600_000, aggregation: Aggregation.HOUR, label: "hour" },
  "31d": { ms: 31 * 86_400_000, aggregation: Aggregation.DAY, label: "day" },
  "1y": {
    ms: 365 * 86_400_000,
    aggregation: Aggregation.MONTH,
    label: "month",
  },
};

/** Loads a gateway only when it belongs to the path's tenant. */
export async function loadGateway(
  user: ChirpStackUser,
  tenantId: string,
  id: string,
  options: RequestOptions,
) {
  const response = await user.getGateway(id, options);
  if (!response.gateway || response.gateway.tenantId !== tenantId) {
    throw new AppError(
      404,
      "NOT_FOUND",
      "This tenant has no gateway with that ID.",
    );
  }
  return { response, gateway: response.gateway };
}

const DUPLICATE =
  "This gateway ID is already registered, possibly in a tenant you cannot see.";

/** ChirpStack has no "unset" location; 0, 0, 0 means none (ADR 044). */
const toUpstreamLocation = (location: GatewayLocation | null) => ({
  latitude: location?.latitude ?? 0,
  longitude: location?.longitude ?? 0,
  altitude: location?.altitude ?? 0,
  source: 0,
  accuracy: 0,
});

export function registerGatewayRoutes(
  app: FastifyInstance,
  {
    requireSession,
    asUser,
    certificates,
  }: RouteContext & { certificates: boolean },
) {
  const session = { preHandler: requireSession };

  /**
   * Loads a gateway and confirms it belongs to the tenant in the path. A
   * global administrator can read any gateway, so without this check a
   * tenant URL could show another tenant's gateway.
   */

  /** GetGateway has no state; ChirpStack computes it only for the list. */
  async function listed(
    user: ChirpStackUser,
    tenantId: string,
    gateway: Gateway,
    options: RequestOptions,
  ) {
    const item = await findInPages(
      (page) =>
        user.listGateways(
          {
            tenantId,
            ...page,
            search: gateway.name,
            multicastGroupId: "",
            orderBy: ListGatewaysRequest_OrderBy.GATEWAY_ID,
            orderByDesc: false,
          },
          options,
        ),
      (candidate) => candidate.gatewayId === gateway.gatewayId,
    );
    if (!item) {
      throw new AppError(
        404,
        "NOT_FOUND",
        "This tenant has no gateway with that ID.",
      );
    }
    return item;
  }

  async function detail(
    user: ChirpStackUser,
    tenantId: string,
    id: string,
    options: RequestOptions,
  ) {
    const { response, gateway } = await loadGateway(
      user,
      tenantId,
      id,
      options,
    );
    const item = await listed(user, tenantId, gateway, options);
    return toGatewayDetail(response, item, certificates);
  }

  app.get(
    "/api/v1/tenants/:tenantId/gateways",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const query = gatewayListQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.listGateways(
          {
            tenantId,
            limit: query.limit,
            offset: query.offset,
            search: query.search,
            multicastGroupId: "",
            orderBy: ORDER[query.orderBy],
            orderByDesc: query.desc,
          },
          options,
        ),
      );
      return toGatewayList(response, query);
    },
  );

  app.post(
    "/api/v1/tenants/:tenantId/gateways",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const body = gatewayCreate.parse(request.body);
      await asUser(request, reply, async (user, options) => {
        // ChirpStack refuses these with a bare INVALID_ARGUMENT; Bytecraft
        // checks first so the reason can be named (ADR 043).
        const { tenant } = await user.getTenant(tenantId, options);
        if (tenant && !tenant.canHaveGateways) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "This tenant is not allowed to have gateways.",
          );
        }
        if (tenant && tenant.maxGatewayCount > 0) {
          const { totalCount } = await user.listGateways(
            {
              tenantId,
              limit: 1,
              offset: 0,
              search: "",
              multicastGroupId: "",
              orderBy: ListGatewaysRequest_OrderBy.NAME,
              orderByDesc: false,
            },
            options,
          );
          if (totalCount >= tenant.maxGatewayCount) {
            throw new AppError(
              400,
              "LIMIT_EXCEEDED",
              "This tenant has reached its gateway limit.",
            );
          }
        }
        // A visible duplicate is named precisely; an invisible one (another
        // tenant) answers 403 here and surfaces from the create below.
        const existing = await user
          .getGateway(body.gatewayId, options)
          .catch((error: unknown) => {
            if (
              error instanceof ChirpStackError &&
              (error.statusCode === 403 || error.statusCode === 404)
            ) {
              return undefined;
            }
            throw error;
          });
        if (existing) throw conflict(DUPLICATE);
        try {
          await user.createGateway(
            {
              gatewayId: body.gatewayId,
              tenantId,
              name: body.name,
              description: body.description,
              location: toUpstreamLocation(body.location),
              tags: body.tags,
              metadata: {},
              statsInterval: body.statsInterval,
              downlinkPriority: body.downlinkPriority,
            },
            options,
          );
        } catch (error) {
          // v4.20.2 reports the primary-key violation as INTERNAL. Tenant
          // rules were checked above, so a duplicate ID is the known cause.
          if (error instanceof ChirpStackError && error.statusCode === 502) {
            throw conflict(DUPLICATE);
          }
          throw error;
        }
      });
      request.log.info(
        { event: "gateway-create", tenantId, gatewayId: body.gatewayId },
        "gateway",
      );
      return reply
        .code(201)
        .send(gatewayCreated.parse({ gatewayId: body.gatewayId }));
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/gateways/:gatewayId",
    session,
    async (request, reply) => {
      const { tenantId, gatewayId: id } = params.gateway.parse(request.params);
      return asUser(request, reply, (user, options) =>
        detail(user, tenantId, id, options),
      );
    },
  );

  app.patch(
    "/api/v1/tenants/:tenantId/gateways/:gatewayId",
    session,
    async (request, reply) => {
      const { tenantId, gatewayId: id } = params.gateway.parse(request.params);
      const body = gatewayPatch.parse(request.body);
      const result = await asUser(request, reply, async (user, options) => {
        const { gateway } = await loadGateway(user, tenantId, id, options);
        // UpdateGateway replaces every editable field: merge (ADR 038).
        await user.updateGateway(
          {
            ...gateway,
            ...(body.name !== undefined && { name: body.name }),
            ...(body.description !== undefined && {
              description: body.description,
            }),
            ...(body.location !== undefined && {
              location: toUpstreamLocation(body.location),
            }),
            ...(body.tags !== undefined && { tags: body.tags }),
            ...(body.statsInterval !== undefined && {
              statsInterval: body.statsInterval,
            }),
            ...(body.downlinkPriority !== undefined && {
              downlinkPriority: body.downlinkPriority,
            }),
          },
          options,
        );
        return detail(user, tenantId, id, options);
      });
      request.log.info(
        { event: "gateway-update", tenantId, gatewayId: id },
        "gateway",
      );
      return result;
    },
  );

  app.delete(
    "/api/v1/tenants/:tenantId/gateways/:gatewayId",
    session,
    async (request, reply) => {
      const { tenantId, gatewayId: id } = params.gateway.parse(request.params);
      await asUser(request, reply, async (user, options) => {
        await loadGateway(user, tenantId, id, options);
        await user.deleteGateway(id, options);
      });
      request.log.info(
        { event: "gateway-delete", tenantId, gatewayId: id },
        "gateway",
      );
      return reply.code(204).send();
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/gateways/:gatewayId/metrics",
    session,
    async (request, reply) => {
      const { tenantId, gatewayId: id } = params.gateway.parse(request.params);
      const { range } = gatewayMetricsQuery.parse(request.query);
      const preset = RANGES[range];
      const end = new Date();
      const start = new Date(end.getTime() - preset.ms);
      const response = await asUser(request, reply, async (user, options) => {
        await loadGateway(user, tenantId, id, options);
        return user.getGatewayMetrics(
          { gatewayId: id, start, end, aggregation: preset.aggregation },
          options,
        );
      });
      return gatewayMetrics.parse({
        range,
        aggregation: preset.label,
        start: start.toISOString(),
        end: end.toISOString(),
        rxPackets: toMetric(response.rxPackets),
        txPackets: toMetric(response.txPackets),
        rxPacketsPerFrequency: toMetric(response.rxPacketsPerFreq),
        txPacketsPerFrequency: toMetric(response.txPacketsPerFreq),
        rxPacketsPerDataRate: toMetric(response.rxPacketsPerDr),
        txPacketsPerDataRate: toMetric(response.txPacketsPerDr),
        txPacketsPerStatus: toMetric(response.txPacketsPerStatus),
      });
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/gateways/:gatewayId/duty-cycle-metrics",
    session,
    async (request, reply) => {
      const { tenantId, gatewayId: id } = params.gateway.parse(request.params);
      z.object({})
        .strict()
        .parse(request.query ?? {});
      const end = new Date();
      const start = new Date(end.getTime() - 3_600_000);
      const response = await asUser(request, reply, async (user, options) => {
        await loadGateway(user, tenantId, id, options);
        return user.getGatewayDutyCycleMetrics(
          { gatewayId: id, start, end },
          options,
        );
      });
      return gatewayDutyCycle.parse({
        start: start.toISOString(),
        end: end.toISOString(),
        maxLoadPercentage: toMetric(response.maxLoadPercentage),
        windowPercentage: toMetric(response.windowPercentage),
      });
    },
  );

  app.post(
    "/api/v1/tenants/:tenantId/gateways/:gatewayId/certificate",
    session,
    async (request, reply) => {
      const { tenantId, gatewayId: id } = params.gateway.parse(request.params);
      z.object({})
        .strict()
        .parse(request.body ?? {});
      if (!certificates) {
        throw new AppError(
          501,
          "UNSUPPORTED_CAPABILITY",
          "This deployment does not issue gateway client certificates.",
        );
      }
      const response = await asUser(request, reply, async (user, options) => {
        await loadGateway(user, tenantId, id, options);
        return user.generateGatewayClientCertificate(id, options);
      });
      // The key material is never logged; only the event is.
      request.log.info(
        { event: "gateway-certificate", tenantId, gatewayId: id },
        "gateway",
      );
      return reply.header("cache-control", "no-store").send(
        gatewayCertificate.parse({
          tlsCert: response.tlsCert,
          tlsKey: response.tlsKey,
          caCert: response.caCert,
          expiresAt: response.expiresAt?.toISOString() ?? null,
        }),
      );
    },
  );
}
