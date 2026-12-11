import { createHash, randomUUID } from "node:crypto";
import Fastify from "fastify";
import type { FastifyReply, FastifyRequest } from "fastify";
import { ZodError, z } from "zod";
import { ChirpStackError } from "@bytecraft/chirpstack-client";
import type {
  ChirpStackClient,
  ChirpStackUser,
  RequestOptions,
} from "@bytecraft/chirpstack-client";
import {
  CSRF_HEADER,
  authSettings,
  listQuery,
  loginRequest,
  passwordChangeRequest,
  uuid,
} from "@bytecraft/shared";
import type { AppConfig } from "./config.ts";
import {
  clearedSessionCookie,
  readCookie,
  sessionCookie,
  sessionCookieName,
} from "./http/cookies.ts";
import { AppError, authRequired } from "./http/errors.ts";
import { toMe, toTenantDetail, toTenantList } from "./mappers.ts";
import { registerAdminRoutes } from "./routes/admin.ts";
import { registerGatewayRoutes } from "./routes/gateways.ts";
import { registerApplicationRoutes } from "./routes/applications.ts";
import { registerAdvancedRoutes } from "./routes/advanced.ts";
import { registerDeviceRoutes } from "./routes/devices.ts";
import { registerMonitoringRoutes } from "./routes/monitoring.ts";
import type { StreamLimits } from "./routes/monitoring.ts";
import { registerProfileRoutes } from "./routes/profiles.ts";
import { SessionStore, csrfMatches } from "./session/store.ts";
import type { Session } from "./session/store.ts";
import { Throttle } from "./session/throttle.ts";

export type Upstream = Pick<
  ChirpStackClient,
  "check" | "close" | "login" | "settings"
>;

export type AppOptions = Pick<
  AppConfig,
  "publicOrigin" | "secureCookie" | "session" | "trustProxy" | "logLevel"
> & {
  /** Test hook: receives every log line (default stdout). */
  logStream?: { write(line: string): void };
  /** ADR 046: the upstream issues gateway client certificates. */
  gatewayCertificates?: boolean;
  mqttCertificates?: boolean;
  now?: () => number;
  /** Test hook: live stream bridge limits (ADR 064). */
  streamLimits?: Partial<StreamLimits>;
  /** Login throttles: attempts per source, failures per account. */
  throttle?: { perSource: number; perAccount: number };
};

declare module "fastify" {
  interface FastifyRequest {
    bytecraftSession: Session | null;
  }
  interface FastifyInstance {
    /** "METHOD /path" of every registered route, for contract drift checks. */
    bytecraftRoutes: string[];
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const testOptions: AppOptions = {
  publicOrigin: "http://127.0.0.1:3000",
  secureCookie: false,
  session: { idleMs: 1_800_000, maxMs: 28_800_000, maxSessions: 100 },
  trustProxy: [],
  logLevel: "silent",
};

export function createApp(upstream: Upstream, options: AppOptions) {
  const app = Fastify({
    logger: {
      level: options.logLevel,
      // Never log headers: they carry the session cookie and CSRF token.
      redact: ["req.headers", "res.headers"],
      ...(options.logStream && { stream: options.logStream }),
    },
    trustProxy: options.trustProxy.length ? options.trustProxy : false,
    bodyLimit: 64 * 1024,
    genReqId: () => randomUUID(),
  });
  const now = options.now ?? Date.now;
  const sessions = new SessionStore({ ...options.session, now });
  const sourceThrottle = new Throttle(
    options.throttle?.perSource ?? 20,
    5 * 60_000,
    50_000,
    now,
  );
  const accountThrottle = new Throttle(
    options.throttle?.perAccount ?? 5,
    15 * 60_000,
    50_000,
    now,
  );
  const cookieName = sessionCookieName(options.secureCookie);
  const cookiePolicy = {
    secure: options.secureCookie,
    maxAgeSeconds: Math.floor(options.session.maxMs / 1000),
  };
  const sweeper = setInterval(() => sessions.sweep(), 60_000);
  sweeper.unref();

  const registeredRoutes: string[] = [];
  app.decorate("bytecraftRoutes", registeredRoutes);
  app.addHook("onRoute", (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) {
      if (method !== "HEAD") registeredRoutes.push(`${method} ${route.url}`);
    }
  });

  // Only JSON bodies: a cross-site form cannot send them without CORS preflight.
  app.removeContentTypeParser("text/plain");
  app.decorateRequest("bytecraftSession", null);

  app.addHook("onClose", async () => {
    clearInterval(sweeper);
    sessions.clear();
    upstream.close();
  });

  app.addHook("onSend", async (request, reply, payload) => {
    reply.header("X-Request-Id", request.id);
    if (request.url.startsWith("/api/v1/")) {
      reply.header("Cache-Control", "no-store");
    }
    return payload;
  });

  // Origin validation for every state-changing API request, signed in or not.
  app.addHook("onRequest", async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    if (!request.url.startsWith("/api/")) return;
    const origin = request.headers.origin;
    const sameOrigin =
      origin === undefined
        ? request.headers["sec-fetch-site"] === "same-origin"
        : origin === options.publicOrigin;
    if (!sameOrigin) {
      throw new AppError(403, "CSRF_REJECTED", "The request was rejected.");
    }
  });

  app.setErrorHandler((error, request, reply) => {
    const send = (statusCode: number, code: string, message: string) =>
      reply.code(statusCode).send({
        error: { code, message, requestId: request.id },
      });
    if (error instanceof AppError) {
      if (error.retryAfterSeconds) {
        reply.header("Retry-After", String(error.retryAfterSeconds));
      }
      return send(error.statusCode, error.code, error.message);
    }
    if (error instanceof ChirpStackError) {
      return send(error.statusCode, error.code, error.message);
    }
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "The request is invalid.",
          requestId: request.id,
          fieldErrors: z.flattenError(error).fieldErrors,
        },
      });
    }
    const statusCode =
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode >= 400 &&
      error.statusCode < 500
        ? error.statusCode
        : 500;
    if (statusCode === 500) request.log.error({ err: error }, "unhandled");
    if (statusCode === 413) {
      return send(413, "LIMIT_EXCEEDED", "The request is too large.");
    }
    return statusCode < 500
      ? send(statusCode, "VALIDATION_ERROR", "The request is invalid.")
      : send(500, "INTERNAL_ERROR", "The operation could not be completed.");
  });

  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({
      error: {
        code: "NOT_FOUND",
        message: "The resource was not found.",
        requestId: request.id,
      },
    }),
  );

  /** Cancels upstream work when the client goes away. */
  function cancellation(reply: FastifyReply): RequestOptions & {
    done: () => void;
  } {
    const controller = new AbortController();
    const abort = () => {
      if (!reply.sent) controller.abort();
    };
    reply.raw.once("close", abort);
    return {
      signal: controller.signal,
      done: () => reply.raw.removeListener("close", abort),
    };
  }

  function endSession(request: FastifyRequest, reply: FastifyReply) {
    sessions.destroy(request.bytecraftSession?.id);
    request.bytecraftSession = null;
    reply.header("Set-Cookie", clearedSessionCookie(options.secureCookie));
  }

  /** Resolves the caller's session; unsafe methods also need the CSRF token. */
  async function requireSession(request: FastifyRequest, reply: FastifyReply) {
    const id = readCookie(request.headers.cookie, cookieName);
    const session = sessions.get(id);
    if (!session) {
      if (id)
        reply.header("Set-Cookie", clearedSessionCookie(options.secureCookie));
      throw authRequired();
    }
    if (
      !SAFE_METHODS.has(request.method) &&
      !csrfMatches(session, request.headers[CSRF_HEADER])
    ) {
      throw new AppError(403, "CSRF_REJECTED", "The request was rejected.");
    }
    request.bytecraftSession = session;
  }

  /**
   * Runs an upstream call as the session user. 401 ends the session. Because
   * v4.20.2 also answers inactive users with a denial on resource calls
   * (ADR 029), a 403 re-checks Profile and ends the session if it fails.
   */
  async function asUser<T>(
    request: FastifyRequest,
    reply: FastifyReply,
    call: (user: ChirpStackUser, options: RequestOptions) => Promise<T>,
  ): Promise<T> {
    const session = request.bytecraftSession;
    if (!session) throw authRequired();
    const { done, ...callOptions } = cancellation(reply);
    try {
      return await call(session.user, callOptions);
    } catch (error) {
      if (error instanceof ChirpStackError && error.statusCode === 401) {
        endSession(request, reply);
        throw authRequired();
      }
      if (error instanceof ChirpStackError && error.statusCode === 403) {
        try {
          await session.user.profile(callOptions);
        } catch (recheck) {
          if (
            recheck instanceof ChirpStackError &&
            recheck.statusCode === 401
          ) {
            endSession(request, reply);
            throw authRequired();
          }
        }
        throw new AppError(
          403,
          "ACCESS_DENIED",
          "You do not have permission to access this resource.",
        );
      }
      throw error;
    } finally {
      done();
    }
  }

  const meFor = (session: Session, profile: Parameters<typeof toMe>[0]) =>
    toMe(profile, {
      csrfToken: session.csrfToken,
      idleExpiresAt: sessions.idleExpiresAt(session),
      absoluteExpiresAt: session.absoluteExpiresAt,
    });

  const accountKey = (email: string) =>
    createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

  function throttled(retryAfterSeconds: number) {
    return new AppError(
      429,
      "LIMIT_EXCEEDED",
      "Too many attempts. Try again later.",
      retryAfterSeconds,
    );
  }

  app.get("/api", async () => ({ service: "bytecraft-api" }));

  app.get("/health/live", async (_request, reply) =>
    reply.header("Cache-Control", "no-store").send({ status: "alive" }),
  );

  app.get("/health/ready", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
    const { done, ...callOptions } = cancellation(reply);
    try {
      await upstream.check(callOptions);
      return reply.send({ status: "ready" });
    } catch (error) {
      if (!(error instanceof ChirpStackError)) throw error;
      return reply.code(503).send({ status: "unavailable" });
    } finally {
      done();
    }
  });

  app.get("/api/v1/auth/settings", async (_request, reply) => {
    const { done, ...callOptions } = cancellation(reply);
    try {
      const settings = await upstream.settings(callOptions);
      return authSettings.parse({
        openIdConnect: { enabled: settings.openidConnect?.enabled ?? false },
        oauth2: { enabled: settings.oauth2?.enabled ?? false },
      });
    } finally {
      done();
    }
  });

  app.post("/api/v1/auth/login", async (request, reply) => {
    const sourceWait = sourceThrottle.hit(request.ip);
    if (sourceWait) throw throttled(sourceWait);
    const credentials = loginRequest.parse(request.body);
    const account = accountKey(credentials.email);
    const accountWait = accountThrottle.retryAfter(account);
    if (accountWait) throw throttled(accountWait);

    const { done, ...callOptions } = cancellation(reply);
    let user: ChirpStackUser;
    let profile: Awaited<ReturnType<ChirpStackUser["profile"]>>;
    try {
      user = await upstream.login(credentials, callOptions);
      profile = await user.profile(callOptions);
    } catch (error) {
      if (error instanceof ChirpStackError && error.statusCode === 401) {
        accountThrottle.hit(account);
        request.log.info({ event: "login", result: "rejected" }, "auth");
        throw new AppError(
          401,
          "INVALID_CREDENTIALS",
          "The email or password is incorrect.",
        );
      }
      throw error;
    } finally {
      done();
    }
    if (!profile.user) throw new ChirpStackError(13);

    // Rotate: any session presented with this request is discarded.
    sessions.destroy(readCookie(request.headers.cookie, cookieName));
    const session = sessions.create({
      user,
      userId: profile.user.id,
      email: profile.user.email,
    });
    if (!session) {
      throw new AppError(
        503,
        "LIMIT_EXCEEDED",
        "Too many active sessions. Try again later.",
      );
    }
    accountThrottle.reset(account);
    request.log.info(
      { event: "login", result: "success", userId: session.userId },
      "auth",
    );
    reply.header("Set-Cookie", sessionCookie(session.id, cookiePolicy));
    return meFor(session, profile);
  });

  app.post("/api/v1/auth/logout", async (request, reply) => {
    const session = sessions.get(
      readCookie(request.headers.cookie, cookieName),
    );
    if (session) {
      if (!csrfMatches(session, request.headers[CSRF_HEADER])) {
        throw new AppError(403, "CSRF_REJECTED", "The request was rejected.");
      }
      sessions.destroy(session.id);
      request.log.info({ event: "logout", userId: session.userId }, "auth");
    }
    reply.header("Set-Cookie", clearedSessionCookie(options.secureCookie));
    return reply.code(204).send();
  });

  app.get(
    "/api/v1/auth/me",
    { preHandler: requireSession },
    async (request, reply) => {
      const profile = await asUser(request, reply, (user, callOptions) =>
        user.profile(callOptions),
      );
      return meFor(request.bytecraftSession!, profile);
    },
  );

  app.post(
    "/api/v1/auth/password",
    { preHandler: requireSession },
    async (request, reply) => {
      const session = request.bytecraftSession!;
      const body = passwordChangeRequest.parse(request.body);
      const account = accountKey(session.email);
      const wait = accountThrottle.retryAfter(account);
      if (wait) throw throttled(wait);
      const { done, ...callOptions } = cancellation(reply);
      try {
        // Re-authenticate so a stolen session alone cannot change the password.
        const verifier = await upstream.login(
          { email: session.email, password: body.currentPassword },
          callOptions,
        );
        void verifier;
      } catch (error) {
        if (error instanceof ChirpStackError && error.statusCode === 401) {
          accountThrottle.hit(account);
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "The current password is incorrect.",
          );
        }
        throw error;
      } finally {
        done();
      }
      await asUser(request, reply, (user, callOptions) =>
        user.updatePassword(session.userId, body.newPassword, callOptions),
      );
      request.log.info(
        { event: "password-change", userId: session.userId },
        "auth",
      );
      return reply.code(204).send();
    },
  );

  app.get(
    "/api/v1/tenants",
    { preHandler: requireSession },
    async (request, reply) => {
      const query = listQuery.parse(request.query);
      const response = await asUser(request, reply, (user, callOptions) =>
        user.listTenants(query, callOptions),
      );
      return toTenantList(response, query);
    },
  );

  app.get(
    "/api/v1/tenants/:tenantId",
    { preHandler: requireSession },
    async (request, reply) => {
      const { tenantId } = z
        .object({ tenantId: uuid })
        .strict()
        .parse(request.params);
      const response = await asUser(request, reply, (user, callOptions) =>
        user.getTenant(tenantId, callOptions),
      );
      return toTenantDetail(response);
    },
  );

  registerAdminRoutes(app, { requireSession, asUser });
  registerGatewayRoutes(app, {
    requireSession,
    asUser,
    certificates: options.gatewayCertificates ?? false,
  });
  registerProfileRoutes(app, { requireSession, asUser });
  registerDeviceRoutes(app, { requireSession, asUser });
  registerAdvancedRoutes(app, { requireSession, asUser });
  registerApplicationRoutes(app, {
    requireSession,
    asUser,
    mqttCertificates: options.mqttCertificates ?? false,
  });
  registerMonitoringRoutes(app, {
    requireSession,
    asUser,
    sessionLive: (id) => sessions.isLive(id),
    onSessionEnd: (listener) => sessions.onEnd(listener),
    // Before the server waits for open connections, end every live view.
    onClose: (listener) => app.addHook("preClose", async () => listener()),
    ...(options.streamLimits && { limits: options.streamLimits }),
  });

  return app;
}
