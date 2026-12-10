// M6 application and integration routes. Every call runs as the signed-in
// user, so ChirpStack's ApplicationAccess / ApplicationsAccess rules decide
// who may do what (ADR 017), including read-only and read-write application
// links. Applications are addressed under their tenant (ADR 054).
// Integration credentials are write-only (ADR 055); MQTT client certificates
// are opt-in per deployment (ADR 056). Bytecraft never contacts an
// integration endpoint itself: ChirpStack does, when device events arrive.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { IntegrationKind as UpstreamKind } from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  RequestOptions,
} from "@bytecraft/chirpstack-client";
import {
  applicationCreated,
  applicationInput,
  applicationPatch,
  integrationCreate,
  integrationKind,
  integrationList,
  integrationPatch,
  listQuery,
  mqttCertificate,
  uuid,
} from "@bytecraft/shared";
import type { IntegrationKind } from "@bytecraft/shared";
import {
  emptyIntegration,
  kindNames,
  toApplicationDetail,
  toApplicationList,
  toApplicationUsage,
  toIntegrationDetail,
  writeIntegration,
} from "../applicationMappers.ts";
import { AppError } from "../http/errors.ts";
import { changes, explain } from "./support.ts";
import type { RouteContext } from "./support.ts";

const params = {
  tenant: z.object({ tenantId: uuid }).strict(),
  application: z.object({ tenantId: uuid, applicationId: uuid }).strict(),
  integration: z
    .object({ tenantId: uuid, applicationId: uuid, kind: integrationKind })
    .strict(),
};

const noBody = z.object({}).strict();

/** Rules of ChirpStack's own forms that the RPCs do not enforce. */
function checkIntegration(
  kind: IntegrationKind,
  config: Record<string, unknown>,
) {
  if (
    kind === "influxdb" &&
    (config.version === 0 || config.version === 2) &&
    !String(config.db ?? "").trim()
  ) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "InfluxDB v1 and v3 need a database name.",
    );
  }
}

export function registerApplicationRoutes(
  app: FastifyInstance,
  {
    requireSession,
    asUser,
    mqttCertificates,
  }: RouteContext & { mqttCertificates: boolean },
) {
  const session = { preHandler: requireSession };

  /**
   * Loads an application and confirms it belongs to the tenant in the path.
   * A global administrator can read any application, so without this check
   * a tenant URL could show another tenant's application.
   */
  async function load(
    user: ChirpStackUser,
    tenantId: string,
    id: string,
    options: RequestOptions,
  ) {
    const response = await user.getApplication(id, options);
    if (!response.application || response.application.tenantId !== tenantId) {
      throw new AppError(
        404,
        "NOT_FOUND",
        "This tenant has no application with that ID.",
      );
    }
    return { response, application: response.application };
  }

  // --- Applications ---------------------------------------------------------

  app.get(
    "/api/v1/tenants/:tenantId/applications",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const query = listQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.listApplications(tenantId, query, options),
      );
      return toApplicationList(response, query);
    },
  );

  app.post(
    "/api/v1/tenants/:tenantId/applications",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const input = applicationInput.parse(request.body);
      const { id } = await asUser(request, reply, (user, options) =>
        user.createApplication(
          {
            id: "",
            tenantId,
            name: input.name,
            description: input.description,
            tags: input.tags,
          },
          options,
        ),
      );
      request.log.info(
        { event: "application-create", tenantId, applicationId: id },
        "application",
      );
      return reply.code(201).send(applicationCreated.parse({ id }));
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/applications/:applicationId",
    session,
    async (request, reply) => {
      const { tenantId, applicationId } = params.application.parse(
        request.params,
      );
      const { response } = await asUser(request, reply, (user, options) =>
        load(user, tenantId, applicationId, options),
      );
      return toApplicationDetail(response);
    },
  );

  app.patch(
    "/api/v1/tenants/:tenantId/applications/:applicationId",
    session,
    async (request, reply) => {
      const { tenantId, applicationId } = params.application.parse(
        request.params,
      );
      const patch = changes(applicationPatch.parse(request.body));
      const response = await asUser(request, reply, async (user, options) => {
        const { application } = await load(
          user,
          tenantId,
          applicationId,
          options,
        );
        // UpdateApplication replaces every field: merge (ADR 038).
        await user.updateApplication({ ...application, ...patch }, options);
        return (await load(user, tenantId, applicationId, options)).response;
      });
      request.log.info(
        { event: "application-update", tenantId, applicationId },
        "application",
      );
      return toApplicationDetail(response);
    },
  );

  app.delete(
    "/api/v1/tenants/:tenantId/applications/:applicationId",
    session,
    async (request, reply) => {
      const { tenantId, applicationId } = params.application.parse(
        request.params,
      );
      await asUser(request, reply, async (user, options) => {
        await load(user, tenantId, applicationId, options);
        await user.deleteApplication(applicationId, options);
      });
      request.log.info(
        { event: "application-delete", tenantId, applicationId },
        "application",
      );
      return reply.code(204).send();
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/applications/:applicationId/usage",
    session,
    async (request, reply) => {
      const { tenantId, applicationId } = params.application.parse(
        request.params,
      );
      return asUser(request, reply, async (user, options) => {
        await load(user, tenantId, applicationId, options);
        const [profiles, tags] = await Promise.all([
          user.listApplicationDeviceProfiles(applicationId, options),
          user.listApplicationDeviceTags(applicationId, options),
        ]);
        return toApplicationUsage(profiles, tags);
      });
    },
  );

  // --- Integrations ---------------------------------------------------------

  app.get(
    "/api/v1/tenants/:tenantId/applications/:applicationId/integrations",
    session,
    async (request, reply) => {
      const { tenantId, applicationId } = params.application.parse(
        request.params,
      );
      const response = await asUser(request, reply, async (user, options) => {
        await load(user, tenantId, applicationId, options);
        return user.listIntegrations(applicationId, options);
      });
      const configured = response.result
        .map((item) => kindNames[UpstreamKind[item.kind] ?? ""])
        .filter((kind): kind is IntegrationKind => kind !== undefined)
        .sort();
      return integrationList.parse({
        configured,
        mqtt: { certificates: mqttCertificates },
      });
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/applications/:applicationId/integrations/:kind",
    session,
    async (request, reply) => {
      const { tenantId, applicationId, kind } = params.integration.parse(
        request.params,
      );
      const stored = await asUser(request, reply, async (user, options) => {
        await load(user, tenantId, applicationId, options);
        return explain(user.getIntegration(kind, applicationId, options), {
          404: "This application has no integration of that kind.",
        });
      });
      // Credentials stay on the server: only whether each is set.
      return toIntegrationDetail(kind, stored);
    },
  );

  app.post(
    "/api/v1/tenants/:tenantId/applications/:applicationId/integrations/:kind",
    session,
    async (request, reply) => {
      const { tenantId, applicationId, kind } = params.integration.parse(
        request.params,
      );
      const body = integrationCreate(kind).parse(request.body);
      const message = writeIntegration(
        kind,
        emptyIntegration(kind, applicationId),
        body.config,
        body.secrets,
      );
      checkIntegration(kind, message as unknown as Record<string, unknown>);
      const stored = await asUser(request, reply, async (user, options) => {
        await load(user, tenantId, applicationId, options);
        await explain(user.createIntegration(kind, message, options), {
          409: "This application already has an integration of that kind.",
        });
        return user.getIntegration(kind, applicationId, options);
      });
      request.log.info(
        { event: "integration-create", tenantId, applicationId, kind },
        "application",
      );
      return reply.code(201).send(toIntegrationDetail(kind, stored));
    },
  );

  app.patch(
    "/api/v1/tenants/:tenantId/applications/:applicationId/integrations/:kind",
    session,
    async (request, reply) => {
      const { tenantId, applicationId, kind } = params.integration.parse(
        request.params,
      );
      const body = integrationPatch(kind).parse(request.body);
      const stored = await asUser(request, reply, async (user, options) => {
        await load(user, tenantId, applicationId, options);
        const base = await explain(
          user.getIntegration(kind, applicationId, options),
          { 404: "This application has no integration of that kind." },
        );
        if (!base) throw new AppError(404, "NOT_FOUND", "No integration.");
        // Update replaces every field: start from the stored message so
        // credentials and fields not sent are kept.
        const message = writeIntegration(
          kind,
          { ...base, applicationId },
          (body.config ?? {}) as Record<string, unknown>,
          (body.secrets ?? {}) as Record<string, unknown>,
        );
        checkIntegration(kind, message as unknown as Record<string, unknown>);
        await user.updateIntegration(kind, message, options);
        return user.getIntegration(kind, applicationId, options);
      });
      request.log.info(
        { event: "integration-update", tenantId, applicationId, kind },
        "application",
      );
      return toIntegrationDetail(kind, stored);
    },
  );

  app.delete(
    "/api/v1/tenants/:tenantId/applications/:applicationId/integrations/:kind",
    session,
    async (request, reply) => {
      const { tenantId, applicationId, kind } = params.integration.parse(
        request.params,
      );
      await asUser(request, reply, async (user, options) => {
        await load(user, tenantId, applicationId, options);
        await explain(user.deleteIntegration(kind, applicationId, options), {
          404: "This application has no integration of that kind.",
        });
      });
      request.log.info(
        { event: "integration-delete", tenantId, applicationId, kind },
        "application",
      );
      return reply.code(204).send();
    },
  );

  app.post(
    "/api/v1/tenants/:tenantId/applications/:applicationId/integrations/mqtt/certificate",
    session,
    async (request, reply) => {
      const { tenantId, applicationId } = params.application.parse(
        request.params,
      );
      noBody.parse(request.body ?? {});
      if (!mqttCertificates) {
        throw new AppError(
          501,
          "UNSUPPORTED_CAPABILITY",
          "This deployment does not issue MQTT client certificates.",
        );
      }
      const response = await asUser(request, reply, async (user, options) => {
        await load(user, tenantId, applicationId, options);
        return user.generateMqttIntegrationClientCertificate(
          applicationId,
          options,
        );
      });
      // The key material is never logged; only the event is.
      request.log.info(
        { event: "mqtt-certificate", tenantId, applicationId },
        "application",
      );
      return reply.header("cache-control", "no-store").send(
        mqttCertificate.parse({
          tlsCert: response.tlsCert,
          tlsKey: response.tlsKey,
          caCert: response.caCert,
          expiresAt: response.expiresAt?.toISOString() ?? null,
        }),
      );
    },
  );
}
