// M8 monitoring: network summaries, device metrics, global search, server
// version and live frame/event streams. Every upstream call runs as the
// signed-in user; nothing is stored (no Bytecraft telemetry, ADR 063/064).
import { once } from "node:events";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { ChirpStackError } from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  LogItem as UpstreamLogItem,
  RequestOptions,
} from "@bytecraft/chirpstack-client";
import {
  STREAM_LIMITS,
  devEui,
  deviceLinkMetrics,
  deviceMetrics,
  deviceMetricsQuery,
  gatewayId,
  networkSummary,
  searchQuery,
  searchResponse,
  serverVersion,
  uuid,
} from "@bytecraft/shared";
import type {
  LogItem,
  SearchResult,
  StreamEndReason,
  StreamKind,
} from "@bytecraft/shared";
import { AppError } from "../http/errors.ts";
import { toMetric } from "../mappers.ts";
import type { Session } from "../session/store.ts";
import { device as scopedDevice } from "./devices.ts";
import { RANGES, loadGateway } from "./gateways.ts";
import type { RouteContext } from "./support.ts";

const tenantParams = z.object({ tenantId: uuid }).strict();
const deviceParams = z
  .object({ tenantId: uuid, applicationId: uuid, devEui })
  .strict();
const gatewayParams = z.object({ tenantId: uuid, gatewayId }).strict();
const devicePath =
  "/api/v1/tenants/:tenantId/applications/:applicationId/devices/:devEui";

export type StreamLimits = Record<keyof typeof STREAM_LIMITS, number>;

export type MonitoringContext = RouteContext & {
  /** True while the session exists and has not expired (no idle refresh). */
  sessionLive: (id: string) => boolean;
  /** Registers a callback for when a session ends; returns an unsubscribe. */
  onSessionEnd: (listener: (id: string) => void) => () => void;
  /** Called on server close so open streams end cleanly. */
  onClose: (listener: () => void) => void;
  limits?: Partial<StreamLimits>;
};

// --- Mapping ------------------------------------------------------------------

const searchKinds = new Set(["tenant", "application", "device", "gateway"]);

/** Upstream rows are flat; keep only the fields each kind defines. */
export function toSearchResult(
  row: Parameters<typeof mapSearch>[0][number],
): SearchResult | undefined {
  if (!searchKinds.has(row.kind)) return undefined;
  const base = {
    score: row.score,
    tenantId: row.tenantId,
    tenantName: row.tenantName,
  };
  switch (row.kind) {
    case "tenant":
      return { kind: "tenant", ...base };
    case "application":
      return {
        kind: "application",
        ...base,
        applicationId: row.applicationId,
        applicationName: row.applicationName,
      };
    case "device":
      return {
        kind: "device",
        ...base,
        applicationId: row.applicationId,
        applicationName: row.applicationName,
        devEui: row.deviceDevEui,
        deviceName: row.deviceName,
      };
    default:
      return {
        kind: "gateway",
        ...base,
        gatewayId: row.gatewayId,
        gatewayName: row.gatewayName,
      };
  }
}
function mapSearch(
  rows: Awaited<ReturnType<ChirpStackUser["globalSearch"]>>["result"],
) {
  return rows.flatMap((row) => toSearchResult(row) ?? []);
}

/** LogItem as sent to the browser: JSON bodies parsed, large ones dropped. */
export function toLogItem(
  item: UpstreamLogItem,
  maxBytes: number = STREAM_LIMITS.maxItemBytes,
): LogItem {
  const truncated = Buffer.byteLength(item.body, "utf8") > maxBytes;
  let body: unknown = null;
  if (!truncated) {
    try {
      body = JSON.parse(item.body) as unknown;
    } catch {
      body = item.body;
    }
  }
  return {
    id: item.id,
    time: item.time?.toISOString() ?? null,
    description: item.description,
    properties: item.properties,
    body,
    truncated,
  };
}

// --- Live stream bridge (ADR 064) ----------------------------------------------

type Opened = {
  /** Re-checks access with the user's own credential; throws on loss. */
  recheck: (options: RequestOptions) => Promise<unknown>;
  open: (signal: AbortSignal) => AsyncIterable<UpstreamLogItem>;
};

function endReason(error: unknown): StreamEndReason {
  if (error instanceof ChirpStackError) {
    if (error.statusCode === 401) return "signed-out";
    if (error.statusCode === 403 || error.statusCode === 404)
      return "permission-lost";
  }
  if (error instanceof AppError && error.statusCode === 404)
    return "permission-lost";
  return "upstream-unavailable";
}

export function registerMonitoringRoutes(
  app: FastifyInstance,
  context: MonitoringContext,
) {
  const { requireSession, asUser } = context;
  const session = { preHandler: requireSession };
  const limits: StreamLimits = { ...STREAM_LIMITS, ...context.limits };
  const perSession = new Map<string, Set<AbortController>>();
  let open = 0;

  const endAll = (ids?: string) => {
    for (const [id, streams] of perSession) {
      if (ids !== undefined && id !== ids) continue;
      for (const controller of streams) controller.abort("signed-out");
    }
  };
  context.onSessionEnd((id) => endAll(id));
  context.onClose(() => {
    for (const streams of perSession.values())
      for (const controller of streams) controller.abort("server-shutdown");
  });

  /**
   * Checks scope (normal JSON errors), then hijacks the reply into a
   * text/event-stream. Ends with one `end` event naming the reason.
   */
  async function stream(
    request: FastifyRequest,
    reply: FastifyReply,
    kind: StreamKind,
    prepare: (user: ChirpStackUser, options: RequestOptions) => Promise<Opened>,
  ) {
    const current = request.bytecraftSession as Session;
    const mine = perSession.get(current.id) ?? new Set<AbortController>();
    if (mine.size >= limits.perSession || open >= limits.perProcess) {
      throw new AppError(
        429,
        "LIMIT_EXCEEDED",
        mine.size >= limits.perSession
          ? `At most ${limits.perSession} live views can be open per session. Close one and try again.`
          : "Too many live views are open on this server. Try again later.",
      );
    }
    // Scope and access are checked before any stream is opened.
    const opened = await asUser(request, reply, prepare);

    const controller = new AbortController();
    mine.add(controller);
    perSession.set(current.id, mine);
    open += 1;
    const raw = reply.raw;
    let clientGone = false;
    raw.once("close", () => {
      clientGone = true;
      controller.abort("client-closed");
    });

    reply.hijack();
    raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
      "X-Request-Id": request.id,
      Connection: "keep-alive",
    });
    const send = async (chunk: string) => {
      if (clientGone) return;
      if (!raw.write(chunk)) {
        await once(raw, "drain", { signal: controller.signal }).catch(
          () => undefined,
        );
      }
    };
    await send(": open\n\n");
    request.log.info(
      { event: "stream-open", kind, userId: current.userId },
      "monitoring",
    );

    let reason: StreamEndReason = "upstream-closed";
    const finish = (why: StreamEndReason) => {
      if (controller.signal.aborted) return;
      reason = why;
      controller.abort(why);
    };
    const expiry = setTimeout(() => finish("expired"), limits.maxDurationMs);
    const heartbeat = setInterval(
      () => void send(": ping\n\n"),
      limits.heartbeatMs,
    );
    let checking = false;
    const recheck = setInterval(() => {
      if (checking) return;
      if (!context.sessionLive(current.id)) {
        finish("signed-out");
        return;
      }
      checking = true;
      opened
        .recheck({ signal: controller.signal })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const why = endReason(error);
          // A transient outage does not end the view; the stream will.
          if (why !== "upstream-unavailable") finish(why);
        })
        .finally(() => {
          checking = false;
        });
    }, limits.recheckMs);

    try {
      for await (const item of opened.open(controller.signal)) {
        await send(
          `event: item\ndata: ${JSON.stringify(toLogItem(item, limits.maxItemBytes))}\n\n`,
        );
      }
    } catch (error) {
      finish(endReason(error));
    } finally {
      const aborted = controller.signal.reason as string | undefined;
      if (aborted === "signed-out" || aborted === "server-shutdown") {
        reason = aborted;
      }
      clearTimeout(expiry);
      clearInterval(heartbeat);
      clearInterval(recheck);
      controller.abort("done");
      mine.delete(controller);
      if (mine.size === 0) perSession.delete(current.id);
      open -= 1;
      if (!clientGone) {
        raw.end(`event: end\ndata: ${JSON.stringify({ reason })}\n\n`);
      }
      request.log.info(
        {
          event: "stream-close",
          kind,
          reason: clientGone ? "client-closed" : reason,
        },
        "monitoring",
      );
    }
  }

  // --- Summaries (ADR 063) ------------------------------------------------------

  const summary = async (
    user: ChirpStackUser,
    tenantId: string,
    options: RequestOptions,
  ) => {
    const [devices, gateways] = await Promise.all([
      user.getDevicesSummary(tenantId, options),
      user.getGatewaysSummary(tenantId, options),
    ]);
    return networkSummary.parse({
      scope: tenantId ? "tenant" : "server",
      devices: {
        active: devices.activeCount,
        inactive: devices.inactiveCount,
        neverSeen: devices.neverSeenCount,
        dataRates: Object.entries(devices.drCount)
          .map(([dataRate, count]) => ({ dataRate: Number(dataRate), count }))
          .sort((a, b) => a.dataRate - b.dataRate),
      },
      gateways: {
        online: gateways.onlineCount,
        offline: gateways.offlineCount,
        neverSeen: gateways.neverSeenCount,
      },
    });
  };

  app.get("/api/v1/dashboard/summary", session, async (request, reply) => {
    z.object({})
      .strict()
      .parse(request.query ?? {});
    return asUser(request, reply, (user, options) =>
      summary(user, "", options),
    );
  });

  app.get(
    "/api/v1/tenants/:tenantId/dashboard/summary",
    session,
    async (request, reply) => {
      const { tenantId } = tenantParams.parse(request.params);
      z.object({})
        .strict()
        .parse(request.query ?? {});
      return asUser(request, reply, (user, options) =>
        summary(user, tenantId, options),
      );
    },
  );

  // --- Search and version (ADR 065/066) ------------------------------------------

  app.get("/api/v1/search", session, async (request, reply) => {
    const { q, limit } = searchQuery.parse(request.query);
    const response = await asUser(request, reply, (user, options) =>
      user.globalSearch({ search: q, limit, offset: 0 }, options),
    );
    return searchResponse.parse({
      items: mapSearch(response.result).slice(0, limit),
    });
  });

  app.get("/api/v1/metadata/version", session, async (request, reply) => {
    const response = await asUser(request, reply, (user, options) =>
      user.getVersion(options),
    );
    return serverVersion.parse({ version: response.version });
  });

  // --- Device metrics ----------------------------------------------------------

  const window = (range: keyof typeof RANGES) => {
    const preset = RANGES[range];
    const end = new Date();
    return {
      preset,
      end,
      start: new Date(end.getTime() - preset.ms),
    };
  };

  app.get(`${devicePath}/metrics`, session, async (request, reply) => {
    const path = deviceParams.parse(request.params);
    const { range } = deviceMetricsQuery.parse(request.query);
    const { preset, start, end } = window(range);
    const response = await asUser(request, reply, async (user, options) => {
      await scopedDevice(user, path, options);
      return user.getDeviceMetrics(
        {
          devEui: path.devEui,
          start,
          end,
          aggregation: preset.aggregation,
        },
        options,
      );
    });
    return deviceMetrics.parse({
      range,
      aggregation: preset.label,
      start: start.toISOString(),
      end: end.toISOString(),
      measurements: Object.entries(response.metrics)
        .map(([key, value]) => ({ key, ...toMetric(value) }))
        .sort((a, b) => a.name.localeCompare(b.name, "en")),
      states: Object.entries(response.states)
        .map(([key, value]) => ({ key, name: value.name, value: value.value }))
        .sort((a, b) => a.name.localeCompare(b.name, "en")),
    });
  });

  app.get(`${devicePath}/link-metrics`, session, async (request, reply) => {
    const path = deviceParams.parse(request.params);
    const { range } = deviceMetricsQuery.parse(request.query);
    const { preset, start, end } = window(range);
    const response = await asUser(request, reply, async (user, options) => {
      await scopedDevice(user, path, options);
      return user.getDeviceLinkMetrics(
        {
          devEui: path.devEui,
          start,
          end,
          aggregation: preset.aggregation,
        },
        options,
      );
    });
    return deviceLinkMetrics.parse({
      range,
      aggregation: preset.label,
      start: start.toISOString(),
      end: end.toISOString(),
      rxPackets: toMetric(response.rxPackets),
      gwRssi: toMetric(response.gwRssi),
      gwSnr: toMetric(response.gwSnr),
      rxPacketsPerFrequency: toMetric(response.rxPacketsPerFreq),
      rxPacketsPerDataRate: toMetric(response.rxPacketsPerDr),
      errors: toMetric(response.errors),
    });
  });

  // --- Live streams --------------------------------------------------------------

  app.get(
    "/api/v1/tenants/:tenantId/gateways/:gatewayId/frames/stream",
    session,
    async (request, reply) => {
      const { tenantId, gatewayId: id } = gatewayParams.parse(request.params);
      z.object({})
        .strict()
        .parse(request.query ?? {});
      await stream(request, reply, "gateway-frames", async (user, options) => {
        await loadGateway(user, tenantId, id, options);
        return {
          recheck: (again) => loadGateway(user, tenantId, id, again),
          open: (signal) => user.streamGatewayFrames(id, signal),
        };
      });
    },
  );

  for (const [suffix, kind] of [
    ["frames", "device-frames"],
    ["events", "device-events"],
  ] as const) {
    app.get(
      `${devicePath}/${suffix}/stream`,
      session,
      async (request, reply) => {
        const path = deviceParams.parse(request.params);
        z.object({})
          .strict()
          .parse(request.query ?? {});
        await stream(request, reply, kind, async (user, options) => {
          await scopedDevice(user, path, options);
          return {
            recheck: (again) => scopedDevice(user, path, again),
            open: (signal) =>
              kind === "device-frames"
                ? user.streamDeviceFrames(path.devEui, signal)
                : user.streamDeviceEvents(path.devEui, signal),
          };
        });
      },
    );
  }
}
