// M9 routes: multicast groups, relays, relay (mesh) gateways and FUOTA
// deployments (ADRs 067-070). Every call runs as the signed-in user. The BFF
// first proves the resource belongs to the path's tenant and application,
// because some upstream checks are wider than the page that shows them.
import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  ChirpStackError,
  ListGatewaysRequest_OrderBy,
  MulticastGroupSchedulingType,
  MulticastGroupType,
  Region,
  RequestFragmentationSessionStatus,
} from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  FuotaDeployment,
  MulticastGroup,
  RequestOptions,
} from "@bytecraft/chirpstack-client";
import {
  FUOTA_MAX_PAYLOAD_BYTES,
  confirmation,
  createdResponse,
  devEui,
  fuotaDetail,
  fuotaDeviceList,
  fuotaDevicesInput,
  fuotaGatewayList,
  fuotaGatewaysInput,
  fuotaInput,
  fuotaJobs,
  fuotaList,
  fuotaPatch,
  gatewayId,
  listQuery,
  memberDeviceList,
  memberGatewayList,
  multicastDeviceInput,
  multicastEnqueue,
  multicastEnqueued,
  multicastGatewayInput,
  multicastGroupDetail,
  multicastGroupInput,
  multicastGroupList,
  multicastGroupPatch,
  multicastKeysReveal,
  multicastQueue,
  pageQuery,
  relayDeviceInput,
  relayDeviceList,
  relayGatewayDetail,
  relayGatewayList,
  relayGatewayPatch,
  relayId,
  relayList,
  uuid,
} from "@bytecraft/shared";
import { AppError } from "../http/errors.ts";
import { toState } from "../mappers.ts";
import { nameOf, valueOf } from "../profileMappers.ts";
import { device } from "./devices.ts";
import { loadGateway } from "./gateways.ts";
import { changes, findInPages, notFound } from "./support.ts";
import type { RouteContext } from "./support.ts";

const tenantPath = "/api/v1/tenants/:tenantId";
const applicationPath = `${tenantPath}/applications/:applicationId`;
const groups = `${applicationPath}/multicast-groups`;
const group = `${groups}/:groupId`;
const relays = `${applicationPath}/relays`;
const relayGateways = `${tenantPath}/relay-gateways`;
const deployments = `${applicationPath}/fuota-deployments`;
const deployment = `${deployments}/:deploymentId`;

const appParams = z.object({ tenantId: uuid, applicationId: uuid }).strict();
const groupParams = appParams.extend({ groupId: uuid });
const groupDeviceParams = groupParams.extend({ devEui });
const groupGatewayParams = groupParams.extend({ gatewayId });
const relayParams = appParams.extend({ relayDevEui: devEui });
const relayDeviceParams = relayParams.extend({ devEui });
const relayGatewayParams = z.object({ tenantId: uuid, relayId }).strict();
const deploymentParams = appParams.extend({ deploymentId: uuid });
type AppScope = z.infer<typeof appParams>;
/** Optional fields that may also be explicitly undefined (patch bodies). */
type Loose<T> = { [K in keyof T]?: T[K] | undefined };

/** Base64 of the largest image plus the other fields. */
export const FUOTA_BODY_LIMIT =
  Math.ceil(FUOTA_MAX_PAYLOAD_BYTES / 3) * 4 + 64 * 1024;

const iso = (value: Date | undefined) => value?.toISOString() ?? null;
const bytes = (payload: { format: "hex" | "base64"; value: string }) =>
  Buffer.from(payload.value, payload.format);

async function application(
  user: ChirpStackUser,
  path: AppScope,
  options: RequestOptions,
) {
  const result = await user.getApplication(path.applicationId, options);
  if (result.application?.tenantId !== path.tenantId)
    throw notFound("application");
}

async function loadGroup(
  user: ChirpStackUser,
  path: z.infer<typeof groupParams>,
  options: RequestOptions,
) {
  await application(user, path, options);
  const result = await user.getMulticastGroup(path.groupId, options);
  const value = result.multicastGroup;
  if (!value || value.applicationId !== path.applicationId) {
    throw notFound("multicast group");
  }
  return value;
}

async function loadDeployment(
  user: ChirpStackUser,
  path: z.infer<typeof deploymentParams>,
  options: RequestOptions,
) {
  await application(user, path, options);
  const result = await user.getFuotaDeployment(path.deploymentId, options);
  const value = result.deployment;
  if (!value || value.applicationId !== path.applicationId) {
    throw notFound("FUOTA deployment");
  }
  return { ...result, deployment: value };
}

function toGroupDetail(value: MulticastGroup) {
  return multicastGroupDetail.parse({
    id: value.id,
    applicationId: value.applicationId,
    name: value.name,
    region: nameOf(Region, value.region),
    mcAddr: value.mcAddr,
    fCnt: value.fCnt,
    groupType: nameOf(MulticastGroupType, value.groupType),
    dr: value.dr,
    frequency: value.frequency,
    classBPingSlotPeriodicity: value.classBPingSlotPeriodicity,
    classCSchedulingType: nameOf(
      MulticastGroupSchedulingType,
      value.classCSchedulingType,
    ),
  });
}

function toUpstreamGroup(
  input: Loose<z.infer<typeof multicastGroupInput>>,
): Partial<MulticastGroup> {
  return {
    ...changes({
      name: input.name,
      mcAddr: input.mcAddr,
      mcNwkSKey: input.mcNwkSKey,
      mcAppSKey: input.mcAppSKey,
      fCnt: input.fCnt,
      dr: input.dr,
      frequency: input.frequency,
      classBPingSlotPeriodicity: input.classBPingSlotPeriodicity,
    }),
    ...(input.region !== undefined && {
      region: valueOf(Region, input.region),
    }),
    ...(input.groupType !== undefined && {
      groupType: valueOf(MulticastGroupType, input.groupType),
    }),
    ...(input.classCSchedulingType !== undefined && {
      classCSchedulingType: valueOf(
        MulticastGroupSchedulingType,
        input.classCSchedulingType,
      ),
    }),
  };
}

function toUpstreamDeployment(
  input: Loose<z.infer<typeof fuotaInput>>,
): Partial<FuotaDeployment> {
  return {
    ...changes({
      name: input.name,
      deviceProfileId: input.deviceProfileId,
      multicastDr: input.multicastDr,
      multicastClassBPingSlotPeriodicity:
        input.multicastClassBPingSlotPeriodicity,
      multicastFrequency: input.multicastFrequency,
      multicastTimeout: input.multicastTimeout,
      calculateMulticastTimeout: input.calculateMulticastTimeout,
      unicastMaxRetryCount: input.unicastMaxRetryCount,
      fragmentationFragmentSize: input.fragmentationFragmentSize,
      calculateFragmentationFragmentSize:
        input.calculateFragmentationFragmentSize,
      fragmentationRedundancyPercentage:
        input.fragmentationRedundancyPercentage,
      onCompleteSetDeviceTags: input.onCompleteSetDeviceTags,
    }),
    ...(input.multicastGroupType !== undefined && {
      multicastGroupType: valueOf(MulticastGroupType, input.multicastGroupType),
    }),
    ...(input.multicastClassCSchedulingType !== undefined && {
      multicastClassCSchedulingType: valueOf(
        MulticastGroupSchedulingType,
        input.multicastClassCSchedulingType,
      ),
    }),
    ...(input.requestFragmentationSessionStatus !== undefined && {
      requestFragmentationSessionStatus: valueOf(
        RequestFragmentationSessionStatus,
        input.requestFragmentationSessionStatus,
      ),
    }),
    ...(input.payload !== undefined && {
      payload: Buffer.from(input.payload, "base64"),
    }),
  };
}

function toDeploymentDetail(
  response: Awaited<ReturnType<ChirpStackUser["getFuotaDeployment"]>>,
  value: FuotaDeployment,
) {
  return fuotaDetail.parse({
    id: value.id,
    name: value.name,
    applicationId: value.applicationId,
    deviceProfileId: value.deviceProfileId,
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
    startedAt: iso(response.startedAt),
    completedAt: iso(response.completedAt),
    multicastGroupType: nameOf(MulticastGroupType, value.multicastGroupType),
    multicastClassCSchedulingType: nameOf(
      MulticastGroupSchedulingType,
      value.multicastClassCSchedulingType,
    ),
    multicastDr: value.multicastDr,
    multicastClassBPingSlotPeriodicity:
      value.multicastClassBPingSlotPeriodicity,
    multicastFrequency: value.multicastFrequency,
    multicastTimeout: value.multicastTimeout,
    calculateMulticastTimeout: value.calculateMulticastTimeout,
    unicastMaxRetryCount: value.unicastMaxRetryCount,
    fragmentationFragmentSize: value.fragmentationFragmentSize,
    calculateFragmentationFragmentSize:
      value.calculateFragmentationFragmentSize,
    fragmentationRedundancyPercentage: value.fragmentationRedundancyPercentage,
    requestFragmentationSessionStatus: nameOf(
      RequestFragmentationSessionStatus,
      value.requestFragmentationSessionStatus,
    ),
    onCompleteSetDeviceTags: value.onCompleteSetDeviceTags,
    payloadBytes: value.payload.length,
    payloadSha256: createHash("sha256").update(value.payload).digest("hex"),
  });
}

function audit(
  request: FastifyRequest,
  event: string,
  fields: Record<string, unknown>,
) {
  request.log.info(
    { event, actorId: request.bytecraftSession?.userId, ...fields },
    "advanced operation completed",
  );
}

/** One write at a time per resource in this process (ADR 011). */
function serialized() {
  const pending = new Map<string, Promise<unknown>>();
  return async <T>(id: string, write: () => Promise<T>): Promise<T> => {
    const previous = pending.get(id);
    const current = (
      previous ? previous.catch(() => undefined) : Promise.resolve()
    ).then(write);
    pending.set(id, current);
    try {
      return await current;
    } finally {
      if (pending.get(id) === current) pending.delete(id);
    }
  };
}

/**
 * With a calculated multicast timeout, pinned ChirpStack refuses an image
 * whose Class C/B session would exceed 2^15 s or beacon periods with gRPC
 * INTERNAL (measured: 640 KiB at Class C, DR3, 10 % redundancy; ADR 069).
 * Keep the 502 but say what usually causes it.
 */
const sessionTooLong = (calculated: boolean) => (error: unknown) => {
  if (calculated && error instanceof ChirpStackError && error.grpcStatus === 13)
    throw new AppError(
      502,
      "UPSTREAM_ERROR",
      "ChirpStack could not save the deployment. With a calculated multicast timeout this happens when the image needs a longer multicast session than LoRaWAN allows: use a higher data rate, less redundancy, a smaller image or a fixed timeout.",
    );
  throw error;
};

export function registerAdvancedRoutes(
  app: FastifyInstance,
  { requireSession, asUser }: RouteContext,
) {
  const session = { preHandler: requireSession };
  const serialize = serialized();

  // ---- Multicast groups (F15) -------------------------------------------
  app.get(groups, session, async (request, reply) => {
    const path = appParams.parse(request.params);
    const query = listQuery.parse(request.query);
    const response = await asUser(request, reply, async (user, options) => {
      await application(user, path, options);
      return user.listMulticastGroups(
        { applicationId: path.applicationId, ...query },
        options,
      );
    });
    return multicastGroupList.parse({
      items: response.result.map((item) => ({
        id: item.id,
        name: item.name,
        region: nameOf(Region, item.region),
        groupType: nameOf(MulticastGroupType, item.groupType),
      })),
      totalCount: response.totalCount,
      limit: query.limit,
      offset: query.offset,
    });
  });

  app.post(groups, session, async (request, reply) => {
    const path = appParams.parse(request.params);
    const input = multicastGroupInput.parse(request.body);
    const { id } = await asUser(request, reply, async (user, options) => {
      await application(user, path, options);
      return user.createMulticastGroup(
        {
          ...(toUpstreamGroup(input) as MulticastGroup),
          id: "",
          applicationId: path.applicationId,
        },
        options,
      );
    });
    audit(request, "multicast-group-create", { ...path, groupId: id });
    return reply.code(201).send(createdResponse.parse({ id }));
  });

  app.get(group, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    const value = await asUser(request, reply, (user, options) =>
      loadGroup(user, path, options),
    );
    return toGroupDetail(value);
  });

  app.patch(group, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    const patch = multicastGroupPatch.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serialize(path.groupId, async () => {
        const current = await loadGroup(user, path, options);
        await user.updateMulticastGroup(
          { ...current, ...toUpstreamGroup(patch) },
          options,
        );
      }),
    );
    audit(request, "multicast-group-update", path);
    return reply.code(204).send();
  });

  app.delete(group, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    confirmation.parse(request.body);
    await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      await user.deleteMulticastGroup(path.groupId, options);
    });
    audit(request, "multicast-group-delete", path);
    return reply.code(204).send();
  });

  app.post(`${group}/keys/reveal`, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    confirmation.parse(request.body);
    const value = await asUser(request, reply, (user, options) =>
      loadGroup(user, path, options),
    );
    audit(request, "multicast-keys-reveal", path);
    return multicastKeysReveal.parse(value);
  });

  app.get(`${group}/devices`, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    const query = listQuery.parse(request.query);
    const response = await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      return user.listDevices(
        {
          applicationId: path.applicationId,
          multicastGroupId: path.groupId,
          limit: query.limit,
          offset: query.offset,
          search: query.search,
        },
        options,
      );
    });
    return memberDeviceList.parse({
      items: response.result.map((item) => ({
        devEui: item.devEui,
        name: item.name,
        lastSeenAt: iso(item.lastSeenAt),
      })),
      totalCount: response.totalCount,
      limit: query.limit,
      offset: query.offset,
    });
  });

  app.post(`${group}/devices`, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    const { devEui: member } = multicastDeviceInput.parse(request.body);
    await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      await device(user, { ...path, devEui: member }, options);
      await user.addMulticastDevice(path.groupId, member, options);
    });
    audit(request, "multicast-device-add", { ...path, devEui: member });
    return reply.code(204).send();
  });

  app.delete(`${group}/devices/:devEui`, session, async (request, reply) => {
    const path = groupDeviceParams.parse(request.params);
    confirmation.parse(request.body);
    await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      await user.removeMulticastDevice(path.groupId, path.devEui, options);
    });
    audit(request, "multicast-device-remove", path);
    return reply.code(204).send();
  });

  app.get(`${group}/gateways`, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    const query = listQuery.parse(request.query);
    const response = await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      return user.listGateways(
        {
          tenantId: path.tenantId,
          multicastGroupId: path.groupId,
          limit: query.limit,
          offset: query.offset,
          search: query.search,
          orderBy: ListGatewaysRequest_OrderBy.NAME,
          orderByDesc: false,
        },
        options,
      );
    });
    return memberGatewayList.parse({
      items: response.result.map((item) => ({
        gatewayId: item.gatewayId,
        name: item.name,
        state: toState(item.state),
      })),
      totalCount: response.totalCount,
      limit: query.limit,
      offset: query.offset,
    });
  });

  app.post(`${group}/gateways`, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    const { gatewayId: member } = multicastGatewayInput.parse(request.body);
    await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      await loadGateway(user, path.tenantId, member, options);
      await user.addMulticastGateway(path.groupId, member, options);
    });
    audit(request, "multicast-gateway-add", { ...path, gatewayId: member });
    return reply.code(204).send();
  });

  app.delete(
    `${group}/gateways/:gatewayId`,
    session,
    async (request, reply) => {
      const path = groupGatewayParams.parse(request.params);
      confirmation.parse(request.body);
      await asUser(request, reply, async (user, options) => {
        await loadGroup(user, path, options);
        await user.removeMulticastGateway(
          path.groupId,
          path.gatewayId,
          options,
        );
      });
      audit(request, "multicast-gateway-remove", path);
      return reply.code(204).send();
    },
  );

  // Upstream lets any tenant member list a queue; the group load first
  // requires read access to the application (ADR 067).
  app.get(`${group}/queue`, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    const response = await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      return user.listMulticastQueue(path.groupId, options);
    });
    return multicastQueue.parse({
      items: response.items.map((item) => ({
        fCnt: item.fCnt,
        fPort: item.fPort,
        data: Buffer.from(item.data).toString("base64"),
        expiresAt: iso(item.expiresAt),
      })),
    });
  });

  app.post(`${group}/queue`, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    const { fPort, expiresAt, payload } = multicastEnqueue.parse(request.body);
    const expiration = expiresAt ? new Date(expiresAt) : undefined;
    if (expiration && expiration.getTime() <= Date.now()) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Choose a future expiration.",
      );
    }
    const { fCnt } = await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      return user.enqueueMulticast(
        {
          multicastGroupId: path.groupId,
          fCnt: 0,
          fPort,
          data: bytes(payload),
          expiresAt: expiration,
        },
        options,
      );
    });
    audit(request, "multicast-enqueue", { ...path, fCnt });
    return reply
      .code(201)
      .send(multicastEnqueued.parse({ fCnt, status: "queued" }));
  });

  app.delete(`${group}/queue`, session, async (request, reply) => {
    const path = groupParams.parse(request.params);
    confirmation.parse(request.body);
    await asUser(request, reply, async (user, options) => {
      await loadGroup(user, path, options);
      await user.flushMulticastQueue(path.groupId, options);
    });
    audit(request, "multicast-queue-flush", path);
    return reply.code(204).send();
  });

  // ---- Relays (F16) ------------------------------------------------------
  app.get(relays, session, async (request, reply) => {
    const path = appParams.parse(request.params);
    const query = pageQuery.parse(request.query);
    const response = await asUser(request, reply, async (user, options) => {
      await application(user, path, options);
      return user.listRelays(path.applicationId, query, options);
    });
    return relayList.parse({
      items: response.result.map((item) => ({
        devEui: item.devEui,
        name: item.name,
      })),
      totalCount: response.totalCount,
      ...query,
    });
  });

  app.get(`${relays}/:relayDevEui/devices`, session, async (request, reply) => {
    const path = relayParams.parse(request.params);
    const query = pageQuery.parse(request.query);
    const response = await asUser(request, reply, async (user, options) => {
      await device(user, { ...path, devEui: path.relayDevEui }, options);
      return user.listRelayDevices(path.relayDevEui, query, options);
    });
    return relayDeviceList.parse({
      items: response.result.map((item) => ({
        devEui: item.devEui,
        name: item.name,
        createdAt: iso(item.createdAt),
      })),
      totalCount: response.totalCount,
      ...query,
    });
  });

  app.post(
    `${relays}/:relayDevEui/devices`,
    session,
    async (request, reply) => {
      const path = relayParams.parse(request.params);
      const { devEui: member } = relayDeviceInput.parse(request.body);
      await asUser(request, reply, async (user, options) => {
        await device(user, { ...path, devEui: path.relayDevEui }, options);
        await device(user, { ...path, devEui: member }, options);
        await user.addRelayDevice(path.relayDevEui, member, options);
      });
      audit(request, "relay-device-add", { ...path, devEui: member });
      return reply.code(204).send();
    },
  );

  app.delete(
    `${relays}/:relayDevEui/devices/:devEui`,
    session,
    async (request, reply) => {
      const path = relayDeviceParams.parse(request.params);
      confirmation.parse(request.body);
      await asUser(request, reply, async (user, options) => {
        await device(user, { ...path, devEui: path.relayDevEui }, options);
        await user.removeRelayDevice(path.relayDevEui, path.devEui, options);
      });
      audit(request, "relay-device-remove", path);
      return reply.code(204).send();
    },
  );

  // ---- Relay (mesh) gateways (F21) --------------------------------------
  app.get(relayGateways, session, async (request, reply) => {
    const { tenantId } = z
      .object({ tenantId: uuid })
      .strict()
      .parse(request.params);
    const query = pageQuery.parse(request.query);
    const response = await asUser(request, reply, (user, options) =>
      user.listRelayGateways(tenantId, query, options),
    );
    return relayGatewayList.parse({
      items: response.result.map((item) => ({
        relayId: item.relayId,
        name: item.name,
        description: item.description,
        state: toState(item.state),
        lastSeenAt: iso(item.lastSeenAt),
        regionConfigId: item.regionConfigId,
        createdAt: iso(item.createdAt),
        updatedAt: iso(item.updatedAt),
      })),
      totalCount: response.totalCount,
      ...query,
    });
  });

  async function loadRelayGateway(
    user: ChirpStackUser,
    path: z.infer<typeof relayGatewayParams>,
    options: RequestOptions,
  ) {
    const response = await user.getRelayGateway(
      path.tenantId,
      path.relayId,
      options,
    );
    const value = response.relayGateway;
    if (!value || value.tenantId !== path.tenantId) {
      throw notFound("relay gateway");
    }
    return { response, value };
  }

  app.get(`${relayGateways}/:relayId`, session, async (request, reply) => {
    const path = relayGatewayParams.parse(request.params);
    const { response, value, listed } = await asUser(
      request,
      reply,
      async (user, options) => {
        const loaded = await loadRelayGateway(user, path, options);
        // GetRelayGateway has no state; ChirpStack computes it for the list.
        const listed = await findInPages(
          async (page) => {
            const list = await user.listRelayGateways(
              path.tenantId,
              page,
              options,
            );
            return { totalCount: list.totalCount, result: list.result };
          },
          (item) => item.relayId === path.relayId,
        ).catch(() => undefined);
        return { ...loaded, listed };
      },
    );
    return relayGatewayDetail.parse({
      tenantId: value.tenantId,
      relayId: value.relayId,
      name: value.name,
      description: value.description,
      statsInterval: value.statsInterval,
      regionConfigId: value.regionConfigId,
      state: listed ? toState(listed.state) : null,
      lastSeenAt: iso(response.lastSeenAt),
      createdAt: iso(response.createdAt),
      updatedAt: iso(response.updatedAt),
    });
  });

  app.patch(`${relayGateways}/:relayId`, session, async (request, reply) => {
    const path = relayGatewayParams.parse(request.params);
    const patch = relayGatewayPatch.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serialize(`relay:${path.tenantId}:${path.relayId}`, async () => {
        const { value } = await loadRelayGateway(user, path, options);
        await user.updateRelayGateway({ ...value, ...changes(patch) }, options);
      }),
    );
    audit(request, "relay-gateway-update", path);
    return reply.code(204).send();
  });

  app.delete(`${relayGateways}/:relayId`, session, async (request, reply) => {
    const path = relayGatewayParams.parse(request.params);
    confirmation.parse(request.body);
    await asUser(request, reply, async (user, options) => {
      await loadRelayGateway(user, path, options);
      await user.deleteRelayGateway(path.tenantId, path.relayId, options);
    });
    audit(request, "relay-gateway-delete", path);
    return reply.code(204).send();
  });

  // ---- FUOTA deployments (F21) ------------------------------------------
  app.get(deployments, session, async (request, reply) => {
    const path = appParams.parse(request.params);
    const query = pageQuery.parse(request.query);
    const response = await asUser(request, reply, async (user, options) => {
      await application(user, path, options);
      return user.listFuotaDeployments(
        { applicationId: path.applicationId, ...query },
        options,
      );
    });
    return fuotaList.parse({
      items: response.result.map((item) => ({
        id: item.id,
        name: item.name,
        createdAt: iso(item.createdAt),
        updatedAt: iso(item.updatedAt),
        startedAt: iso(item.startedAt),
        completedAt: iso(item.completedAt),
      })),
      totalCount: response.totalCount,
      ...query,
    });
  });

  const upload = { preHandler: requireSession, bodyLimit: FUOTA_BODY_LIMIT };

  app.post(deployments, upload, async (request, reply) => {
    const path = appParams.parse(request.params);
    const input = fuotaInput.parse(request.body);
    const { id } = await asUser(request, reply, async (user, options) => {
      await application(user, path, options);
      return user
        .createFuotaDeployment(
          {
            ...(toUpstreamDeployment(input) as FuotaDeployment),
            id: "",
            applicationId: path.applicationId,
            // Fragmentation session details ChirpStack's own form leaves at
            // their defaults.
            fragmentationSessionIndex: 0,
            fragmentationMatrix: 0,
            fragmentationBlockAckDelay: 1,
            fragmentationDescriptor: Buffer.alloc(4),
          },
          options,
        )
        .catch(sessionTooLong(input.calculateMulticastTimeout));
    });
    audit(request, "fuota-create", { ...path, deploymentId: id });
    return reply.code(201).send(createdResponse.parse({ id }));
  });

  app.get(deployment, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const loaded = await asUser(request, reply, (user, options) =>
      loadDeployment(user, path, options),
    );
    return toDeploymentDetail(loaded, loaded.deployment);
  });

  app.patch(deployment, upload, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const patch = fuotaPatch.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serialize(path.deploymentId, async () => {
        const { deployment: current } = await loadDeployment(
          user,
          path,
          options,
        );
        const next = { ...current, ...toUpstreamDeployment(patch) };
        await user
          .updateFuotaDeployment(next, options)
          .catch(sessionTooLong(next.calculateMulticastTimeout));
      }),
    );
    audit(request, "fuota-update", path);
    return reply.code(204).send();
  });

  app.delete(deployment, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    confirmation.parse(request.body);
    await asUser(request, reply, async (user, options) => {
      await loadDeployment(user, path, options);
      await user.deleteFuotaDeployment(path.deploymentId, options);
    });
    audit(request, "fuota-delete", path);
    return reply.code(204).send();
  });

  app.post(`${deployment}/start`, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    confirmation.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serialize(path.deploymentId, async () => {
        await loadDeployment(user, path, options);
        await user.startFuotaDeployment(path.deploymentId, options);
      }),
    );
    audit(request, "fuota-start", path);
    return reply.code(204).send();
  });

  app.get(`${deployment}/devices`, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const query = pageQuery.parse(request.query);
    const response = await asUser(request, reply, async (user, options) => {
      await loadDeployment(user, path, options);
      return user.listFuotaDevices(path.deploymentId, query, options);
    });
    return fuotaDeviceList.parse({
      items: response.result.map((item) => ({
        devEui: item.devEui,
        createdAt: iso(item.createdAt),
        completedAt: iso(item.completedAt),
        mcGroupSetupCompletedAt: iso(item.mcGroupSetupCompletedAt),
        mcSessionCompletedAt: iso(item.mcSessionCompletedAt),
        fragSessionSetupCompletedAt: iso(item.fragSessionSetupCompletedAt),
        fragStatusCompletedAt: iso(item.fragStatusCompletedAt),
        errorMessage: item.errorMsg,
      })),
      totalCount: response.totalCount,
      ...query,
    });
  });

  app.post(`${deployment}/devices`, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const { devEuis } = fuotaDevicesInput.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serialize(path.deploymentId, async () => {
        await loadDeployment(user, path, options);
        await user.addFuotaDevices(path.deploymentId, devEuis, options);
      }),
    );
    audit(request, "fuota-devices-add", { ...path, count: devEuis.length });
    return reply.code(204).send();
  });

  app.delete(`${deployment}/devices`, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const { devEuis } = fuotaDevicesInput.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serialize(path.deploymentId, async () => {
        await loadDeployment(user, path, options);
        await user.removeFuotaDevices(path.deploymentId, devEuis, options);
      }),
    );
    audit(request, "fuota-devices-remove", { ...path, count: devEuis.length });
    return reply.code(204).send();
  });

  app.get(`${deployment}/gateways`, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const query = pageQuery.parse(request.query);
    const response = await asUser(request, reply, async (user, options) => {
      await loadDeployment(user, path, options);
      return user.listFuotaGateways(path.deploymentId, query, options);
    });
    return fuotaGatewayList.parse({
      items: response.result.map((item) => ({
        gatewayId: item.gatewayId,
        createdAt: iso(item.createdAt),
      })),
      totalCount: response.totalCount,
      ...query,
    });
  });

  app.post(`${deployment}/gateways`, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const { gatewayIds } = fuotaGatewaysInput.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serialize(path.deploymentId, async () => {
        await loadDeployment(user, path, options);
        await user.addFuotaGateways(path.deploymentId, gatewayIds, options);
      }),
    );
    audit(request, "fuota-gateways-add", {
      ...path,
      count: gatewayIds.length,
    });
    return reply.code(204).send();
  });

  app.delete(`${deployment}/gateways`, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const { gatewayIds } = fuotaGatewaysInput.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serialize(path.deploymentId, async () => {
        await loadDeployment(user, path, options);
        await user.removeFuotaGateways(path.deploymentId, gatewayIds, options);
      }),
    );
    audit(request, "fuota-gateways-remove", {
      ...path,
      count: gatewayIds.length,
    });
    return reply.code(204).send();
  });

  app.get(`${deployment}/jobs`, session, async (request, reply) => {
    const path = deploymentParams.parse(request.params);
    const response = await asUser(request, reply, async (user, options) => {
      await loadDeployment(user, path, options);
      return user.listFuotaJobs(path.deploymentId, options);
    });
    return fuotaJobs.parse({
      items: response.jobs.map((item) => ({
        job: item.job,
        createdAt: iso(item.createdAt),
        completedAt: iso(item.completedAt),
        maxRetryCount: item.maxRetryCount,
        attemptCount: item.attemptCount,
        schedulerRunAfter: iso(item.schedulerRunAfter),
        warningMessage: item.warningMsg,
        errorMessage: item.errorMsg,
      })),
    });
  });
}
