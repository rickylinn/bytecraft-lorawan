import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  ChirpStackError,
  DeviceOrder,
  MacVersion,
} from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  Device,
  RequestOptions,
} from "@bytecraft/chirpstack-client";
import {
  devEui,
  deviceActivationInput,
  deviceActivationReveal,
  deviceActivationState,
  deviceBulkInput,
  deviceBulkResult,
  deviceConfirmation,
  deviceCreated,
  deviceDetail,
  deviceEnqueue,
  deviceEnqueued,
  deviceInput,
  deviceKeysInput,
  deviceKeysPatch,
  deviceKeysReveal,
  deviceKeysState,
  deviceList,
  deviceListQuery,
  deviceNextDownlinkCounter,
  devicePatch,
  deviceQueue,
  errorBody,
  randomDevAddr,
  uuid,
} from "@bytecraft/shared";
import { AppError } from "../http/errors.ts";
import { changes, notFound } from "./support.ts";
import type { RouteContext } from "./support.ts";

const collection =
  "/api/v1/tenants/:tenantId/applications/:applicationId/devices";
const resource = `${collection}/:devEui`;
const applicationParams = z
  .object({ tenantId: uuid, applicationId: uuid })
  .strict();
const deviceParams = applicationParams.extend({ devEui });
const queueItemParams = deviceParams.extend({ itemId: uuid });
type Scope = z.infer<typeof applicationParams>;
type DeviceScope = z.infer<typeof deviceParams>;

const iso = (date: Date | undefined) => date?.toISOString() ?? null;
const zeroKey = "0".repeat(32);
const order = {
  name: DeviceOrder.NAME,
  devEui: DeviceOrder.DEV_EUI,
  lastSeenAt: DeviceOrder.LAST_SEEN_AT,
  profile: DeviceOrder.DEVICE_PROFILE_NAME,
};

async function application(
  user: ChirpStackUser,
  path: Scope,
  options: RequestOptions,
) {
  const result = await user.getApplication(path.applicationId, options);
  if (result.application?.tenantId !== path.tenantId)
    throw notFound("application");
}

/** Loads a device only when it belongs to the path's application. */
export async function device(
  user: ChirpStackUser,
  path: DeviceScope,
  options: RequestOptions,
) {
  await application(user, path, options);
  const result = await user.getDevice(path.devEui, options);
  if (!result.device || result.device.applicationId !== path.applicationId) {
    throw notFound("device");
  }
  return { ...result, device: result.device };
}

async function profile(
  user: ChirpStackUser,
  id: string,
  options: RequestOptions,
) {
  const { deviceProfile } = await user.getDeviceProfile(id, options);
  if (!deviceProfile) throw notFound("device profile");
  return deviceProfile;
}

async function checkAssignment(
  user: ChirpStackUser,
  path: Scope,
  id: string,
  options: RequestOptions,
) {
  const selected = await profile(user, id, options);
  if (selected.tenantId && selected.tenantId !== path.tenantId) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Choose a device profile from this tenant or the global library.",
    );
  }
}

// Upstream Update checks Read on the destination. Require a live write grant
// before moving a device, in addition to the upstream source-device check.
async function checkDestination(
  user: ChirpStackUser,
  target: Scope,
  options: RequestOptions,
) {
  await application(user, target, options);
  const access = await user.profile(options);
  if (
    !access.user?.isAdmin &&
    !access.tenants.some(
      (entry) =>
        entry.tenantId === target.tenantId &&
        (entry.isAdmin || entry.isDeviceAdmin),
    ) &&
    !access.applications.some(
      (entry) =>
        entry.applicationId === target.applicationId && !entry.isReadOnly,
    )
  ) {
    throw new AppError(
      403,
      "ACCESS_DENIED",
      "You need device write access in the destination application.",
    );
  }
}

async function readKeys(
  user: ChirpStackUser,
  id: string,
  options: RequestOptions,
) {
  try {
    return (await user.getDeviceKeys(id, options)).deviceKeys;
  } catch (error) {
    if (error instanceof ChirpStackError && error.statusCode === 404)
      return undefined;
    throw error;
  }
}

/** Serialize read-modify-write operations from this API instance by DevEUI. */
function deviceWrites() {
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

function audit(request: FastifyRequest, event: string, path: DeviceScope) {
  request.log.info(
    { event, actorId: request.bytecraftSession?.userId, ...path },
    "device operation completed",
  );
}

type DeviceCall<T> = (
  user: ChirpStackUser,
  value: Device,
  options: RequestOptions,
  scope: DeviceScope,
) => Promise<T>;

export function registerDeviceRoutes(
  app: FastifyInstance,
  { requireSession, asUser }: RouteContext,
) {
  const session = { preHandler: requireSession };
  const serializeWrite = deviceWrites();

  function forDevice<T>(
    request: FastifyRequest,
    reply: FastifyReply,
    call: DeviceCall<T>,
    write = false,
  ) {
    const path = deviceParams.parse(request.params);
    return asUser(request, reply, (user, options) => {
      const run = async () =>
        call(user, (await device(user, path, options)).device, options, path);
      return write ? serializeWrite(path.devEui, run) : run();
    });
  }

  app.get(collection, session, async (request, reply) => {
    const path = applicationParams.parse(request.params);
    const query = deviceListQuery.parse(request.query);
    const {
      limit,
      offset,
      search,
      deviceProfileId,
      tagKey,
      tagValue,
      orderBy,
      desc,
    } = query;
    const result = await asUser(request, reply, async (user, options) => {
      await application(user, path, options);
      return user.listDevices(
        {
          limit,
          offset,
          search,
          applicationId: path.applicationId,
          ...(deviceProfileId ? { deviceProfileId } : {}),
          tags: tagKey ? { [tagKey]: tagValue } : {},
          orderBy: order[orderBy],
          orderByDesc: desc === "true",
        },
        options,
      );
    });
    return deviceList.parse({
      totalCount: result.totalCount,
      limit,
      offset,
      items: result.result.map((item) => ({
        ...item,
        lastSeenAt: iso(item.lastSeenAt),
        createdAt: iso(item.createdAt),
        updatedAt: iso(item.updatedAt),
      })),
    });
  });

  app.post(collection, session, async (request, reply) => {
    const path = applicationParams.parse(request.params);
    const { confirm, ...input } = deviceInput.parse(request.body);
    if (input.skipFcntCheck && !confirm) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Confirm disabling frame-counter checks.",
      );
    }
    await asUser(request, reply, (user, options) =>
      serializeWrite(input.devEui, async () => {
        await application(user, path, options);
        await checkAssignment(user, path, input.deviceProfileId, options);
        await user.createDevice(
          { ...input, applicationId: path.applicationId },
          options,
        );
      }),
    );
    return reply.code(201).send(deviceCreated.parse({ devEui: input.devEui }));
  });

  app.get(resource, session, async (request, reply) => {
    const path = deviceParams.parse(request.params);
    return asUser(request, reply, async (user, options) => {
      const result = await device(user, path, options);
      const { variables, ...value } = result.device;
      const assigned = await profile(user, value.deviceProfileId, options);
      return deviceDetail.parse({
        ...value,
        variableNames: Object.keys(variables).sort(),
        supportsOtaa: assigned.supportsOtaa,
        macVersion: MacVersion[assigned.macVersion] ?? "UNRECOGNIZED",
        deviceProfileName: assigned.name,
        lastSeenAt: iso(result.lastSeenAt),
        createdAt: iso(result.createdAt),
        updatedAt: iso(result.updatedAt),
      });
    });
  });

  app.patch(resource, session, async (request, reply) => {
    const { confirm, setVariables, removeVariables, ...patch } =
      devicePatch.parse(request.body);
    await forDevice(
      request,
      reply,
      async (user, value, options, path) => {
        const moving =
          patch.applicationId && patch.applicationId !== value.applicationId;
        const assigning =
          patch.deviceProfileId &&
          patch.deviceProfileId !== value.deviceProfileId;
        if (
          !confirm &&
          (moving ||
            assigning ||
            (patch.isDisabled !== undefined &&
              patch.isDisabled !== value.isDisabled) ||
            Boolean(removeVariables?.length) ||
            (patch.skipFcntCheck !== undefined &&
              patch.skipFcntCheck !== value.skipFcntCheck))
        ) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Confirm application, profile, state, frame-counter changes or variable removal.",
          );
        }
        if (moving && patch.applicationId) {
          await checkDestination(
            user,
            { ...path, applicationId: patch.applicationId },
            options,
          );
        }
        if (assigning && patch.deviceProfileId) {
          await checkAssignment(user, path, patch.deviceProfileId, options);
        }
        const removed = new Set(removeVariables);
        const variables = Object.fromEntries(
          Object.entries(value.variables).filter(([key]) => !removed.has(key)),
        );
        await user.updateDevice(
          {
            ...value,
            ...changes(patch),
            variables: { ...variables, ...setVariables },
          },
          options,
        );
      },
      true,
    );
    return reply.code(204).send();
  });

  app.post(`${collection}/bulk-state`, session, async (request, reply) => {
    const path = applicationParams.parse(request.params);
    const input = deviceBulkInput.parse(request.body);
    await asUser(request, reply, (user, options) =>
      application(user, path, options),
    );
    const items = [];
    for (const id of input.devEuis) {
      try {
        await asUser(request, reply, (user, options) =>
          serializeWrite(id, async () => {
            const { device: value } = await device(
              user,
              { ...path, devEui: id },
              options,
            );
            await user.updateDevice(
              { ...value, isDisabled: input.isDisabled },
              options,
            );
          }),
        );
        items.push({ devEui: id, error: null });
      } catch (error) {
        if (
          !(error instanceof AppError || error instanceof ChirpStackError) ||
          [401, 499].includes(error.statusCode)
        )
          throw error;
        items.push({
          devEui: id,
          error: errorBody.shape.error.shape.code.parse(error.code),
        });
      }
    }
    return deviceBulkResult.parse({ items });
  });

  function action(
    method: "post" | "delete",
    suffix: string,
    call: DeviceCall<unknown>,
  ) {
    app[method](`${resource}${suffix}`, session, async (request, reply) => {
      deviceConfirmation.parse(request.body);
      await forDevice(request, reply, call, true);
      audit(
        request,
        `device:${method}${suffix}`,
        deviceParams.parse(request.params),
      );
      return reply.code(204).send();
    });
  }
  action("delete", "", (user, value, options) =>
    user.deleteDevice(value.devEui, options),
  );
  action("delete", "/keys", (user, value, options) =>
    user.deleteDeviceKeys(value.devEui, options),
  );
  action("post", "/reset-nonces", (user, value, options) =>
    user.resetDeviceNonces(value.devEui, options),
  );
  action("delete", "/activation", (user, value, options) =>
    user.deactivateDevice(value.devEui, options),
  );
  action("delete", "/queue", (user, value, options) =>
    user.flushDeviceQueue(value.devEui, options),
  );

  app.get(`${resource}/keys`, session, (request, reply) =>
    forDevice(request, reply, async (user, value, options) =>
      deviceKeysState.parse({
        configured: Boolean(await readKeys(user, value.devEui, options)),
      }),
    ),
  );
  app.post(`${resource}/keys/reveal`, session, (request, reply) => {
    deviceConfirmation.parse(request.body);
    return forDevice(request, reply, async (user, value, options) => {
      const keys = await readKeys(user, value.devEui, options);
      if (!keys) throw notFound("key configuration");
      audit(request, "device-keys-reveal", deviceParams.parse(request.params));
      return deviceKeysReveal.parse(keys);
    });
  });
  app.post(`${resource}/keys`, session, async (request, reply) => {
    const { nwkKey, appKey, genAppKey } = deviceKeysInput.parse(request.body);
    await forDevice(
      request,
      reply,
      async (user, value, options) => {
        const assigned = await profile(user, value.deviceProfileId, options);
        if (assigned.macVersion === MacVersion.LORAWAN_1_1_0 && !appKey) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "LoRaWAN 1.1 requires an application root key.",
          );
        }
        await user.createDeviceKeys(
          {
            devEui: value.devEui,
            nwkKey,
            appKey: appKey ?? zeroKey,
            genAppKey: genAppKey ?? zeroKey,
          },
          options,
        );
      },
      true,
    );
    return reply.code(204).send();
  });
  app.patch(`${resource}/keys`, session, async (request, reply) => {
    const { nwkKey, appKey, genAppKey } = deviceKeysPatch.parse(request.body);
    await forDevice(
      request,
      reply,
      async (user, value, options) => {
        const keys = await readKeys(user, value.devEui, options);
        if (!keys) throw notFound("key configuration");
        await user.updateDeviceKeys(
          { ...keys, ...changes({ nwkKey, appKey, genAppKey }) },
          options,
        );
      },
      true,
    );
    return reply.code(204).send();
  });

  app.get(`${resource}/activation`, session, (request, reply) =>
    forDevice(request, reply, async (user, value, options) => {
      const result = await user.getDeviceActivation(value.devEui, options);
      return deviceActivationState.parse({
        activation: result.deviceActivation
          ? {
              ...result.deviceActivation,
              externalJoinServer: Boolean(result.joinServerContext),
            }
          : null,
      });
    }),
  );
  app.post(`${resource}/activation/reveal`, session, (request, reply) => {
    deviceConfirmation.parse(request.body);
    return forDevice(request, reply, async (user, value, options) => {
      const { deviceActivation, joinServerContext } =
        await user.getDeviceActivation(value.devEui, options);
      if (!deviceActivation) throw notFound("activation");
      audit(
        request,
        "device-activation-reveal",
        deviceParams.parse(request.params),
      );
      return deviceActivationReveal.parse({
        ...deviceActivation,
        appSKey: joinServerContext ? null : deviceActivation.appSKey || null,
      });
    });
  });
  app.post(`${resource}/activation`, session, async (request, reply) => {
    const {
      devAddr,
      appSKey,
      nwkSEncKey,
      sNwkSIntKey,
      fNwkSIntKey,
      fCntUp,
      nFCntDown,
      aFCntDown,
    } = deviceActivationInput.parse(request.body);
    await forDevice(
      request,
      reply,
      async (user, value, options) => {
        const assigned = await profile(user, value.deviceProfileId, options);
        if (assigned.supportsOtaa) {
          throw new AppError(
            409,
            "PRECONDITION_FAILED",
            "Manual activation requires an ABP device profile.",
          );
        }
        if (
          assigned.macVersion !== MacVersion.LORAWAN_1_1_0 &&
          (sNwkSIntKey !== nwkSEncKey ||
            fNwkSIntKey !== nwkSEncKey ||
            aFCntDown !== nFCntDown)
        ) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "LoRaWAN 1.0 uses one network session key and one downlink counter.",
          );
        }
        await user.activateDevice(
          {
            devEui: value.devEui,
            devAddr,
            appSKey,
            nwkSEncKey,
            sNwkSIntKey,
            fNwkSIntKey,
            fCntUp,
            nFCntDown,
            aFCntDown,
          },
          options,
        );
      },
      true,
    );
    return reply.code(204).send();
  });
  app.post(`${resource}/random-dev-addr`, session, (request, reply) =>
    forDevice(request, reply, async (user, value, options) =>
      randomDevAddr.parse(
        await user.randomDeviceAddress(value.devEui, options),
      ),
    ),
  );

  app.get(`${resource}/queue/next-frame-counter`, session, (request, reply) =>
    forDevice(request, reply, async (user, value, options) =>
      deviceNextDownlinkCounter.parse(
        await user.nextDeviceDownlinkCounter(value.devEui, options),
      ),
    ),
  );
  app.delete(`${resource}/queue/:itemId`, session, async (request, reply) => {
    const { itemId, ...path } = queueItemParams.parse(request.params);
    deviceConfirmation.parse(request.body);
    await asUser(request, reply, (user, options) =>
      serializeWrite(path.devEui, async () => {
        await device(user, path, options);
        await user.deleteDeviceQueueItem(path.devEui, itemId, options);
      }),
    );
    return reply.code(204).send();
  });

  app.get(`${resource}/queue`, session, (request, reply) =>
    forDevice(request, reply, async (user, value, options) => {
      const queue = await user.listDeviceQueue(value.devEui, options);
      return deviceQueue.parse({
        totalCount: queue.totalCount,
        items: queue.result.map((item) => ({
          ...item,
          data: Buffer.from(item.data).toString("base64"),
          expiresAt: iso(item.expiresAt),
          status: item.isPending ? "pending" : "queued",
        })),
      });
    }),
  );
  app.post(`${resource}/queue`, session, async (request, reply) => {
    const { payload, fPort, confirmed, expiresAt, encryptedFrameCounter } =
      deviceEnqueue.parse(request.body);
    const expiration = expiresAt ? new Date(expiresAt) : undefined;
    if (expiration && expiration.getTime() <= Date.now()) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Choose a future expiration.",
      );
    }
    const { id } = await forDevice(
      request,
      reply,
      (user, value, options) =>
        user.enqueueDeviceDownlink(
          {
            id: "",
            devEui: value.devEui,
            fPort,
            confirmed,
            expiresAt: expiration,
            isEncrypted: encryptedFrameCounter !== null,
            fCntDown: encryptedFrameCounter ?? 0,
            isPending: false,
            data:
              payload.format === "json"
                ? Buffer.alloc(0)
                : Buffer.from(payload.value, payload.format),
            object: payload.format === "json" ? payload.value : undefined,
          },
          options,
        ),
      true,
    );
    audit(
      request,
      "device-downlink-enqueue",
      deviceParams.parse(request.params),
    );
    return reply.code(201).send(deviceEnqueued.parse({ id, status: "queued" }));
  });
}
