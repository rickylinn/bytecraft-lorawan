// M3 administration routes: tenants, global users, tenant memberships and API
// keys. Every call runs as the signed-in user; ChirpStack decides (ADR 017).
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  preHandlerAsyncHookHandler,
} from "fastify";
import { z } from "zod";
import { ChirpStackError } from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  RequestOptions,
  TenantUser,
} from "@bytecraft/chirpstack-client";
import {
  apiKeyCreate,
  apiKeyCreated,
  createdResponse,
  listQuery,
  pageQuery,
  passwordReset,
  tenantInput,
  tenantPatch,
  tenantUserAdd,
  tenantUserPatch,
  userCreate,
  userPatch,
  uuid,
} from "@bytecraft/shared";
import { AppError } from "../http/errors.ts";
import {
  toApiKeyList,
  toOptionList,
  toTenantDetail,
  toTenantUserDetail,
  toTenantUserList,
  toUserDetail,
  toUserList,
} from "../mappers.ts";

export type AsUser = <T>(
  request: FastifyRequest,
  reply: FastifyReply,
  call: (user: ChirpStackUser, options: RequestOptions) => Promise<T>,
) => Promise<T>;

export type RouteContext = {
  requireSession: preHandlerAsyncHookHandler;
  asUser: AsUser;
};

const params = {
  tenant: z.object({ tenantId: uuid }).strict(),
  user: z.object({ userId: uuid }).strict(),
  tenantUser: z.object({ tenantId: uuid, userId: uuid }).strict(),
  key: z.object({ keyId: uuid }).strict(),
  tenantKey: z.object({ tenantId: uuid, keyId: uuid }).strict(),
};

/** Maps specific upstream outcomes to clearer, still generic, messages. */
async function explain<T>(
  operation: Promise<T>,
  messages: Partial<Record<number, string>>,
): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof ChirpStackError) {
      const message = messages[error.statusCode];
      if (message)
        throw new AppError(error.statusCode, error.code as never, message);
    }
    throw error;
  }
}

/** Walks an upstream list (bounded) looking for one item. */
async function findInPages<T>(
  load: (page: { limit: number; offset: number }) => Promise<{
    totalCount: number;
    result: T[];
  }>,
  match: (item: T) => boolean,
): Promise<T | undefined> {
  for (let offset = 0; offset < 10_000; offset += 100) {
    const page = await load({ limit: 100, offset });
    const found = page.result.find(match);
    if (found) return found;
    if (offset + page.result.length >= page.totalCount || !page.result.length) {
      return undefined;
    }
  }
  return undefined;
}

/** Patch fields that were actually sent, ready to merge over a fresh Get. */
function changes<T extends object>(
  patch: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as { [K in keyof T]?: Exclude<T[K], undefined> };
}

const notFound = (what: string) =>
  new AppError(404, "NOT_FOUND", `The ${what} was not found.`);

/**
 * ChirpStack v4.20.2 reports unique-key conflicts (a duplicate email or
 * membership) as INTERNAL, which reads as a server failure. Bytecraft looks
 * first with the caller's own permissions and answers 409 (ADR 037). A race
 * between the check and the write still surfaces as the upstream error.
 */
const conflict = (message: string) => new AppError(409, "CONFLICT", message);
const EMAIL_TAKEN = "A user with this email address already exists.";

const selfProtection = (message: string) =>
  new AppError(400, "VALIDATION_ERROR", message);

export function registerAdminRoutes(
  app: FastifyInstance,
  { requireSession, asUser }: RouteContext,
) {
  const session = { preHandler: requireSession };

  /**
   * Membership links may only point at this tenant's own applications and
   * device profiles. ChirpStack v4.20.2 rejects a foreign link with NOT_FOUND,
   * which AddUser callers cannot tell apart from an unknown email, so
   * Bytecraft checks each link first and names the problem (ADR 036).
   */
  async function checkLinks(
    user: ChirpStackUser,
    tenantId: string,
    links: {
      applications?: { applicationId: string }[] | undefined;
      deviceProfiles?: { deviceProfileId: string }[] | undefined;
    },
    options: RequestOptions,
  ) {
    const wanted = {
      applications: new Set(
        links.applications?.map((link) => link.applicationId),
      ),
      deviceProfiles: new Set(
        links.deviceProfiles?.map((link) => link.deviceProfileId),
      ),
    };
    for (const [kind, ids] of Object.entries(wanted) as [
      keyof typeof wanted,
      Set<string>,
    ][]) {
      if (!ids.size) continue;
      const missing = new Set(ids);
      await findInPages(
        (page) =>
          kind === "applications"
            ? user.listApplications(tenantId, { ...page, search: "" }, options)
            : user.listDeviceProfiles(
                tenantId,
                { ...page, search: "" },
                options,
              ),
        (item: { id: string }) => {
          missing.delete(item.id);
          return missing.size === 0;
        },
      );
      if (missing.size) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          kind === "applications"
            ? "An application does not belong to this tenant."
            : "A device profile does not belong to this tenant.",
        );
      }
    }
  }

  // --- Tenants ------------------------------------------------------------

  app.post("/api/v1/tenants", session, async (request, reply) => {
    const body = tenantInput.parse(request.body);
    const { id } = await asUser(request, reply, (user, options) =>
      user.createTenant({ id: "", ...body }, options),
    );
    request.log.info({ event: "tenant-create", tenantId: id }, "admin");
    return reply.code(201).send(createdResponse.parse({ id }));
  });

  app.patch("/api/v1/tenants/:tenantId", session, async (request, reply) => {
    const { tenantId } = params.tenant.parse(request.params);
    const body = tenantPatch.parse(request.body);
    const result = await asUser(request, reply, async (user, options) => {
      const current = await user.getTenant(tenantId, options);
      if (!current.tenant) throw notFound("tenant");
      await user.updateTenant(
        { ...current.tenant, ...changes(body), id: tenantId },
        options,
      );
      return user.getTenant(tenantId, options);
    });
    request.log.info({ event: "tenant-update", tenantId }, "admin");
    return toTenantDetail(result);
  });

  app.delete("/api/v1/tenants/:tenantId", session, async (request, reply) => {
    const { tenantId } = params.tenant.parse(request.params);
    await asUser(request, reply, (user, options) =>
      user.deleteTenant(tenantId, options),
    );
    request.log.info({ event: "tenant-delete", tenantId }, "admin");
    return reply.code(204).send();
  });

  // --- Tenant memberships -------------------------------------------------

  app.get(
    "/api/v1/tenants/:tenantId/users",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const query = pageQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.listTenantUsers(tenantId, query, options),
      );
      return toTenantUserList(response, query);
    },
  );

  app.post(
    "/api/v1/tenants/:tenantId/users",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const body = tenantUserAdd.parse(request.body);
      await asUser(request, reply, async (user, options) => {
        // AddUser looks the email up before authorizing; never let a caller
        // without the right use it to learn which accounts exist (ADR 036).
        const profile = await user.profile(options);
        const allowed =
          profile.user?.isAdmin ||
          profile.tenants.some((t) => t.tenantId === tenantId && t.isAdmin);
        if (!allowed) throw new ChirpStackError(7);
        await checkLinks(user, tenantId, body, options);
        const member = await findInPages(
          (page) => user.listTenantUsers(tenantId, page, options),
          (item) => item.email === body.email,
        );
        if (member)
          throw conflict("This user is already a member of the tenant.");
        const tenantUser: TenantUser = { tenantId, userId: "", ...body };
        return explain(user.addTenantUser(tenantUser, options), {
          404: "No ChirpStack user has this email address.",
        });
      });
      request.log.info({ event: "tenant-user-add", tenantId }, "admin");
      return reply.code(204).send();
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/users/:userId",
    session,
    async (request, reply) => {
      const { tenantId, userId } = params.tenantUser.parse(request.params);
      const response = await asUser(request, reply, (user, options) =>
        user.getTenantUser(tenantId, userId, options),
      );
      return toTenantUserDetail(response);
    },
  );

  app.patch(
    "/api/v1/tenants/:tenantId/users/:userId",
    session,
    async (request, reply) => {
      const { tenantId, userId } = params.tenantUser.parse(request.params);
      const { replaceApplications, applications, ...body } =
        tenantUserPatch.parse(request.body);
      // Fail closed (ADR 042): upstream replaces application assignments on
      // every update and cannot tell us the current ones, so nothing is
      // written unless the caller states the full list and confirms it.
      if (replaceApplications !== true || applications === undefined) {
        throw new AppError(
          428,
          "PRECONDITION_FAILED",
          "Saving a membership replaces all of the member's application assignments, and ChirpStack v4.20.2 cannot report the current ones. Send the complete list in applications and set replaceApplications to true.",
        );
      }
      const result = await asUser(request, reply, async (user, options) => {
        const current = await user.getTenantUser(tenantId, userId, options);
        if (!current.tenantUser) throw notFound("membership");
        await checkLinks(user, tenantId, { ...body, applications }, options);
        // Never merged from Get: v4.20.2 lists every member's links there.
        await user.updateTenantUser(
          {
            ...current.tenantUser,
            ...changes(body),
            applications,
            tenantId,
            userId,
          },
          options,
        );
        return user.getTenantUser(tenantId, userId, options);
      });
      request.log.info(
        {
          event: "tenant-user-update",
          tenantId,
          userId,
          applicationAssignments: applications.length,
        },
        "admin",
      );
      return toTenantUserDetail(result);
    },
  );

  app.delete(
    "/api/v1/tenants/:tenantId/users/:userId",
    session,
    async (request, reply) => {
      const { tenantId, userId } = params.tenantUser.parse(request.params);
      await asUser(request, reply, (user, options) =>
        user.deleteTenantUser(tenantId, userId, options),
      );
      request.log.info(
        { event: "tenant-user-remove", tenantId, userId },
        "admin",
      );
      return reply.code(204).send();
    },
  );

  // --- Global users -------------------------------------------------------

  app.get("/api/v1/users", session, async (request, reply) => {
    const query = pageQuery.parse(request.query);
    const response = await asUser(request, reply, (user, options) =>
      user.listUsers(query, options),
    );
    return toUserList(response, query);
  });

  app.post("/api/v1/users", session, async (request, reply) => {
    const { password, ...fields } = userCreate.parse(request.body);
    const { id } = await asUser(request, reply, async (user, options) => {
      const taken = await findInPages(
        (page) => user.listUsers(page, options),
        (item) => item.email === fields.email,
      );
      if (taken) throw conflict(EMAIL_TAKEN);
      return user.createUser({ id: "", ...fields }, password, options);
    });
    request.log.info({ event: "user-create", userId: id }, "admin");
    return reply.code(201).send(createdResponse.parse({ id }));
  });

  app.get("/api/v1/users/:userId", session, async (request, reply) => {
    const { userId } = params.user.parse(request.params);
    const response = await asUser(request, reply, (user, options) =>
      user.getUser(userId, options),
    );
    return toUserDetail(response);
  });

  app.patch("/api/v1/users/:userId", session, async (request, reply) => {
    const { userId } = params.user.parse(request.params);
    const body = userPatch.parse(request.body);
    if (
      userId === request.bytecraftSession!.userId &&
      (body.isAdmin === false || body.isActive === false)
    ) {
      throw selfProtection(
        "You cannot remove your own administrator rights or deactivate your own account.",
      );
    }
    const result = await asUser(request, reply, async (user, options) => {
      const current = await user.getUser(userId, options);
      if (!current.user) throw notFound("user");
      if (body.email !== undefined && body.email !== current.user.email) {
        const taken = await findInPages(
          (page) => user.listUsers(page, options),
          (item) => item.email === body.email && item.id !== userId,
        );
        if (taken) throw conflict(EMAIL_TAKEN);
      }
      await user.updateUser(
        { ...current.user, ...changes(body), id: userId },
        options,
      );
      return user.getUser(userId, options);
    });
    request.log.info({ event: "user-update", userId }, "admin");
    return toUserDetail(result);
  });

  app.delete("/api/v1/users/:userId", session, async (request, reply) => {
    const { userId } = params.user.parse(request.params);
    if (userId === request.bytecraftSession!.userId) {
      throw selfProtection("You cannot delete your own account.");
    }
    await asUser(request, reply, (user, options) =>
      user.deleteUser(userId, options),
    );
    request.log.info({ event: "user-delete", userId }, "admin");
    return reply.code(204).send();
  });

  app.post(
    "/api/v1/users/:userId/password",
    session,
    async (request, reply) => {
      const { userId } = params.user.parse(request.params);
      const { password } = passwordReset.parse(request.body);
      if (userId === request.bytecraftSession!.userId) {
        throw selfProtection(
          "Change your own password from your account page.",
        );
      }
      await asUser(request, reply, (user, options) =>
        user.updatePassword(userId, password, options),
      );
      request.log.info({ event: "user-password-reset", userId }, "admin");
      return reply.code(204).send();
    },
  );

  // --- API keys -------------------------------------------------------------

  type Scope = { admin: true } | { tenantId: string };

  const listKeys =
    (scope: Scope) => async (request: FastifyRequest, reply: FastifyReply) => {
      const query = pageQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.listApiKeys(scope, query, options),
      );
      return toApiKeyList(response, query);
    };

  const createKey =
    (scope: Scope) => async (request: FastifyRequest, reply: FastifyReply) => {
      const body = apiKeyCreate.parse(request.body);
      const created = await asUser(request, reply, (user, options) =>
        user.createApiKey(scope, body, options),
      );
      // Never log the token.
      request.log.info(
        { event: "api-key-create", keyId: created.id, ...scope },
        "admin",
      );
      return reply
        .code(201)
        .send(apiKeyCreated.parse({ id: created.id, token: created.token }));
    };

  /** Revokes only a key that belongs to the scope named in the path. */
  const deleteKey =
    (scopeOf: (request: FastifyRequest) => { scope: Scope; keyId: string }) =>
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { scope, keyId } = scopeOf(request);
      await asUser(request, reply, async (user, options) => {
        const key = await findInPages(
          (page) => user.listApiKeys(scope, page, options),
          (item) => item.id === keyId,
        );
        if (!key) throw notFound("API key");
        await user.deleteApiKey(keyId, options);
      });
      request.log.info({ event: "api-key-revoke", keyId, ...scope }, "admin");
      return reply.code(204).send();
    };

  app.get("/api/v1/api-keys", session, listKeys({ admin: true }));
  app.post("/api/v1/api-keys", session, createKey({ admin: true }));
  app.delete(
    "/api/v1/api-keys/:keyId",
    session,
    deleteKey((request) => ({
      scope: { admin: true },
      keyId: params.key.parse(request.params).keyId,
    })),
  );
  app.get("/api/v1/tenants/:tenantId/api-keys", session, (request, reply) =>
    listKeys({ tenantId: params.tenant.parse(request.params).tenantId })(
      request,
      reply,
    ),
  );
  app.post("/api/v1/tenants/:tenantId/api-keys", session, (request, reply) =>
    createKey({ tenantId: params.tenant.parse(request.params).tenantId })(
      request,
      reply,
    ),
  );
  app.delete(
    "/api/v1/tenants/:tenantId/api-keys/:keyId",
    session,
    deleteKey((request) => {
      const { tenantId, keyId } = params.tenantKey.parse(request.params);
      return { scope: { tenantId }, keyId };
    }),
  );

  // --- Selection options for membership links -------------------------------

  app.get(
    "/api/v1/tenants/:tenantId/applications",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const query = listQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.listApplications(tenantId, query, options),
      );
      return toOptionList(response, query);
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId/device-profiles",
    session,
    async (request, reply) => {
      const { tenantId } = params.tenant.parse(request.params);
      const query = listQuery.parse(request.query);
      const response = await asUser(request, reply, (user, options) =>
        user.listDeviceProfiles(tenantId, query, options),
      );
      return toOptionList(response, query);
    },
  );
}
