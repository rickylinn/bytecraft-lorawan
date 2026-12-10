// M5 device profile routes. Every call runs as the signed-in user, so
// ChirpStack's DeviceProfile(s)Access and catalog rules decide who may do
// what (ADR 017). Tenant profiles are addressed under their tenant and global
// profiles under /global-device-profiles; Bytecraft refuses a profile whose
// owner differs from the path (ADR 048).
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type {
  ChirpStackUser,
  RequestOptions,
} from "@bytecraft/chirpstack-client";
import {
  createdResponse,
  deviceProfileCopy,
  deviceProfileInput,
  deviceProfilePatch,
  globalProfileQuery,
  listQuery,
  pageQuery,
  regionConfigId,
  uuid,
  vendorProfileQuery,
} from "@bytecraft/shared";
import type { DeviceProfileInput } from "@bytecraft/shared";
import { AppError } from "../http/errors.ts";
import {
  editableFields,
  emptyProfile,
  toDeviceProfileDetail,
  toDeviceProfileList,
  toProfileDeviceDetail,
  toProfileDeviceList,
  toProfileVendor,
  toRegionDetail,
  toRegionOptions,
  toUpstreamProfile,
  toVendorList,
} from "../profileMappers.ts";
import { changes } from "./support.ts";
import type { RouteContext } from "./support.ts";

const params = {
  tenant: z.object({ tenantId: uuid }).strict(),
  profile: z.object({ tenantId: uuid, profileId: uuid }).strict(),
  global: z.object({ profileId: uuid }).strict(),
  vendor: z.object({ vendorId: uuid }).strict(),
  device: z.object({ vendorId: uuid, deviceId: uuid }).strict(),
};

/**
 * Codec scripts can be large; these routes accept up to 1 MiB of JSON, which
 * holds the 256 KiB script limit even when every character is escaped.
 */
const PROFILE_BODY_LIMIT = 1024 * 1024;

/** null addresses a global profile. */
type Owner = string | null;

const wrongOwner = (owner: Owner) =>
  new AppError(
    404,
    "NOT_FOUND",
    owner === null
      ? "There is no global device profile with that ID."
      : "This tenant has no device profile with that ID.",
  );

export function registerProfileRoutes(
  app: FastifyInstance,
  { requireSession, asUser }: RouteContext,
) {
  const session = { preHandler: requireSession };
  const writes = { preHandler: requireSession, bodyLimit: PROFILE_BODY_LIMIT };

  /**
   * Loads a profile and confirms its owner matches the path. A global
   * administrator can read every profile, and every user can read global
   * ones, so without this check a tenant URL could show a foreign profile.
   */
  async function load(
    user: ChirpStackUser,
    owner: Owner,
    id: string,
    options: RequestOptions,
  ) {
    const response = await user.getDeviceProfile(id, options);
    const profile = response.deviceProfile;
    if (
      !profile ||
      (profile.tenantId === "" ? null : profile.tenantId) !== owner
    ) {
      throw wrongOwner(owner);
    }
    return { response, profile };
  }

  async function create(
    user: ChirpStackUser,
    owner: Owner,
    fields: DeviceProfileInput,
    options: RequestOptions,
  ) {
    const { id } = await user.createDeviceProfile(
      toUpstreamProfile(fields, emptyProfile(owner ?? "")),
      options,
    );
    return id;
  }

  /** UpdateDeviceProfile replaces every editable field: merge (ADR 049). */
  async function update(
    user: ChirpStackUser,
    owner: Owner,
    id: string,
    patch: z.infer<typeof deviceProfilePatch>,
    options: RequestOptions,
  ) {
    const { profile } = await load(user, owner, id, options);
    const merged = { ...editableFields(profile), ...changes(patch) };
    await user.updateDeviceProfile(toUpstreamProfile(merged, profile), options);
    const fresh = await load(user, owner, id, options);
    return toDeviceProfileDetail(fresh.response);
  }

  // Tenant device profiles --------------------------------------------------

  app.get(
    "/api/v1/tenants/:tenantId/device-profiles",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const query = listQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.listDeviceProfiles(tenantId, query, options),
      );
      return toDeviceProfileList(response, query);
    },
  );

  app.post(
    "/api/v1/tenants/:tenantId/device-profiles",
    writes,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const body = deviceProfileInput.parse(request.body);
      const id = await asUser(request, reply, (user, options) =>
        create(user, tenantId, body, options),
      );
      request.log.info(
        { event: "device-profile-create", tenantId, deviceProfileId: id },
        "device profile",
      );
      return reply.code(201).send(createdResponse.parse({ id }));
    },
  );

  app.post(
    "/api/v1/tenants/:tenantId/device-profiles/copy",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const body = deviceProfileCopy.parse(request.body);
      const id = await asUser(request, reply, async (user, options) => {
        // Same as ChirpStack's own "Copy device profile": every editable
        // field of the global profile, owned by the tenant (ADR 050).
        const { profile } = await load(
          user,
          null,
          body.globalProfileId,
          options,
        );
        const fields = editableFields(profile);
        return create(
          user,
          tenantId,
          { ...fields, name: body.name ?? fields.name },
          options,
        );
      });
      request.log.info(
        {
          event: "device-profile-copy",
          tenantId,
          deviceProfileId: id,
          globalProfileId: body.globalProfileId,
        },
        "device profile",
      );
      return reply.code(201).send(createdResponse.parse({ id }));
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/device-profiles/:profileId",
    session,
    async (request, reply) => {
      const { tenantId, profileId } = params.profile.parse(request.params);
      const { response } = await asUser(request, reply, (user, options) =>
        load(user, tenantId, profileId, options),
      );
      return toDeviceProfileDetail(response);
    },
  );

  app.patch(
    "/api/v1/tenants/:tenantId/device-profiles/:profileId",
    writes,
    async (request, reply) => {
      const { tenantId, profileId } = params.profile.parse(request.params);
      const body = deviceProfilePatch.parse(request.body);
      const result = await asUser(request, reply, (user, options) =>
        update(user, tenantId, profileId, body, options),
      );
      request.log.info(
        {
          event: "device-profile-update",
          tenantId,
          deviceProfileId: profileId,
        },
        "device profile",
      );
      return result;
    },
  );

  app.delete(
    "/api/v1/tenants/:tenantId/device-profiles/:profileId",
    session,
    async (request, reply) => {
      const { tenantId, profileId } = params.profile.parse(request.params);
      await asUser(request, reply, async (user, options) => {
        await load(user, tenantId, profileId, options);
        await user.deleteDeviceProfile(profileId, options);
      });
      request.log.info(
        {
          event: "device-profile-delete",
          tenantId,
          deviceProfileId: profileId,
        },
        "device profile",
      );
      return reply.code(204).send();
    },
  );

  // Global device profiles ---------------------------------------------------

  app.get("/api/v1/global-device-profiles", session, async (request, reply) => {
    const query = globalProfileQuery.parse(request.query);
    const response = await asUser(request, reply, (user, options) =>
      user.listGlobalDeviceProfiles(
        {
          limit: query.limit,
          offset: query.offset,
          search: query.search,
          deviceId: query.deviceId ?? "",
        },
        options,
      ),
    );
    return toDeviceProfileList(response, query);
  });

  app.post("/api/v1/global-device-profiles", writes, async (request, reply) => {
    const body = deviceProfileInput.parse(request.body);
    const id = await asUser(request, reply, (user, options) =>
      create(user, null, body, options),
    );
    request.log.info(
      { event: "global-device-profile-create", deviceProfileId: id },
      "device profile",
    );
    return reply.code(201).send(createdResponse.parse({ id }));
  });

  app.get(
    "/api/v1/global-device-profiles/by-vendor-profile",
    session,
    async (request, reply) => {
      const query = vendorProfileQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.getDeviceProfileByProfileId(
          query.vendorId,
          query.vendorProfileId,
          options,
        ),
      );
      return toDeviceProfileDetail(response);
    },
  );

  app.get(
    "/api/v1/global-device-profiles/:profileId",
    session,
    async (request, reply) => {
      const { profileId } = params.global.parse(request.params);
      const { response } = await asUser(request, reply, (user, options) =>
        load(user, null, profileId, options),
      );
      return toDeviceProfileDetail(response);
    },
  );

  app.patch(
    "/api/v1/global-device-profiles/:profileId",
    writes,
    async (request, reply) => {
      const { profileId } = params.global.parse(request.params);
      const body = deviceProfilePatch.parse(request.body);
      const result = await asUser(request, reply, (user, options) =>
        update(user, null, profileId, body, options),
      );
      request.log.info(
        { event: "global-device-profile-update", deviceProfileId: profileId },
        "device profile",
      );
      return result;
    },
  );

  app.delete(
    "/api/v1/global-device-profiles/:profileId",
    session,
    async (request, reply) => {
      const { profileId } = params.global.parse(request.params);
      await asUser(request, reply, async (user, options) => {
        await load(user, null, profileId, options);
        await user.deleteDeviceProfile(profileId, options);
      });
      request.log.info(
        { event: "global-device-profile-delete", deviceProfileId: profileId },
        "device profile",
      );
      return reply.code(204).send();
    },
  );

  // Vendor / device catalog (read for every user, delete for global admins) --

  app.get("/api/v1/profile-vendors", session, async (request, reply) => {
    const query = pageQuery.parse(request.query);
    const response = await asUser(request, reply, (user, options) =>
      user.listProfileVendors(query, options),
    );
    return toVendorList(response, query);
  });

  app.get(
    "/api/v1/profile-vendors/:vendorId",
    session,
    async (request, reply) => {
      const { vendorId } = params.vendor.parse(request.params);
      const response = await asUser(request, reply, (user, options) =>
        user.getProfileVendor(vendorId, options),
      );
      return toProfileVendor(response);
    },
  );

  app.delete(
    "/api/v1/profile-vendors/:vendorId",
    session,
    async (request, reply) => {
      const { vendorId } = params.vendor.parse(request.params);
      await asUser(request, reply, (user, options) =>
        user.deleteProfileVendor(vendorId, options),
      );
      request.log.info(
        { event: "profile-vendor-delete", vendorId },
        "device profile",
      );
      return reply.code(204).send();
    },
  );

  app.get(
    "/api/v1/profile-vendors/:vendorId/devices",
    session,
    async (request, reply) => {
      const { vendorId } = params.vendor.parse(request.params);
      const query = pageQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.listProfileDevices({ ...query, vendorId }, options),
      );
      return toProfileDeviceList(response, query);
    },
  );

  /** A catalog device must belong to the vendor in the path. */
  async function loadDevice(
    user: ChirpStackUser,
    vendorId: string,
    deviceId: string,
    options: RequestOptions,
  ) {
    const response = await user.getProfileDevice(deviceId, options);
    if (!response.device || response.device.vendorId !== vendorId) {
      throw new AppError(
        404,
        "NOT_FOUND",
        "This vendor has no catalog device with that ID.",
      );
    }
    return response;
  }

  app.get(
    "/api/v1/profile-vendors/:vendorId/devices/:deviceId",
    session,
    async (request, reply) => {
      const { vendorId, deviceId } = params.device.parse(request.params);
      const response = await asUser(request, reply, (user, options) =>
        loadDevice(user, vendorId, deviceId, options),
      );
      return toProfileDeviceDetail(response);
    },
  );

  app.delete(
    "/api/v1/profile-vendors/:vendorId/devices/:deviceId",
    session,
    async (request, reply) => {
      const { vendorId, deviceId } = params.device.parse(request.params);
      await asUser(request, reply, async (user, options) => {
        await loadDevice(user, vendorId, deviceId, options);
        await user.deleteProfileDevice(deviceId, options);
      });
      request.log.info(
        { event: "profile-device-delete", vendorId, deviceId },
        "device profile",
      );
      return reply.code(204).send();
    },
  );

  // Form metadata ------------------------------------------------------------

  app.get(
    "/api/v1/metadata/adr-algorithms",
    session,
    async (request, reply) => {
      z.object({})
        .strict()
        .parse(request.query ?? {});
      const response = await asUser(request, reply, (user, options) =>
        user.listAdrAlgorithms(options),
      );
      return {
        items: response.result.map((item) => ({
          id: item.id,
          name: item.name,
        })),
      };
    },
  );

  app.get("/api/v1/metadata/regions", session, async (request, reply) => {
    z.object({})
      .strict()
      .parse(request.query ?? {});
    const response = await asUser(request, reply, (user, options) =>
      user.listRegions(options),
    );
    return toRegionOptions(response);
  });

  app.get(
    "/api/v1/metadata/regions/:regionConfigId",
    session,
    async (request, reply) => {
      const { regionConfigId: id } = z
        .object({ regionConfigId })
        .strict()
        .parse(request.params);
      const response = await asUser(request, reply, (user, options) =>
        user.getRegion(id, options),
      );
      return toRegionDetail(response);
    },
  );
}
