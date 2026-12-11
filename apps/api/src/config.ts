import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { X509Certificate } from "node:crypto";
import type { ConnectionOptions } from "@bytecraft/chirpstack-client";

type Mode = "development" | "bundled" | "standalone";

export class ConfigurationError extends Error {}

function integer(
  value: string,
  variable: string,
  minimum: number,
  maximum: number,
) {
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || parsed < minimum || parsed > maximum) {
    throw new ConfigurationError(
      `${variable} must be an integer from ${minimum} to ${maximum}.`,
    );
  }
  return parsed;
}

function endpointHost(endpoint: string): string {
  const parts = /^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/.exec(endpoint);
  const host = parts?.[1] ?? parts?.[2];
  const port = parts?.[3];
  const dnsName =
    /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;
  if (
    !host ||
    !port ||
    (parts?.[1] ? isIP(host) !== 6 : !isIP(host) && !dnsName.test(host))
  ) {
    throw new ConfigurationError(
      "CHIRPSTACK_GRPC_HOST must be a host:port endpoint.",
    );
  }
  integer(port, "CHIRPSTACK_GRPC_HOST port", 1, 65535);
  return host.toLowerCase();
}

function readCa(path: string): Buffer {
  try {
    const data = readFileSync(path);
    const pem = data.toString("ascii").trim();
    const blocks = pem.match(
      /-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g,
    );
    if (
      !blocks ||
      pem
        .replace(
          /-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g,
          "",
        )
        .trim()
    ) {
      throw new Error();
    }
    for (const block of blocks) new X509Certificate(block);
    return data;
  } catch {
    throw new ConfigurationError(
      "CHIRPSTACK_GRPC_CA_FILE must be a readable PEM certificate bundle.",
    );
  }
}

const logLevels = [
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "silent",
] as const;
type LogLevel = (typeof logLevels)[number];

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The browser origin users load Bytecraft from. HTTPS is required except on
 * loopback, which browsers treat as a secure context; the cookie is marked
 * Secure with the __Host- prefix exactly when the origin is HTTPS.
 */
function origin(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigurationError(
      "BYTECRAFT_PUBLIC_ORIGIN must be the browser origin, e.g. https://lorawan.example.com.",
    );
  }
  const secure = url.protocol === "https:";
  if (
    url.origin !== value.replace(/\/$/, "") ||
    url.username ||
    url.password ||
    !(secure || (url.protocol === "http:" && loopbackHosts.has(url.hostname)))
  ) {
    throw new ConfigurationError(
      "BYTECRAFT_PUBLIC_ORIGIN must be an https origin, or http on loopback, without a path.",
    );
  }
  return { href: url.origin, secure };
}

/** Proxy addresses whose X-Forwarded-For is trusted (proxy-addr syntax). */
function trustedProxies(value: string): string[] {
  const entries = value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of entries) {
    const [address, prefix, extra] = entry.split("/");
    const keyword = ["loopback", "linklocal", "uniquelocal"].includes(entry);
    const family = isIP(address ?? "");
    const validPrefix =
      prefix === undefined ||
      (/^\d+$/.test(prefix) && Number(prefix) <= (family === 6 ? 128 : 32));
    if (!keyword && (!family || !validPrefix || extra !== undefined)) {
      throw new ConfigurationError(
        "BYTECRAFT_TRUST_PROXY must list IP addresses, CIDR ranges or loopback, linklocal, uniquelocal.",
      );
    }
  }
  return entries;
}

export type AppConfig = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const mode: Mode | undefined =
    env.BYTECRAFT_MODE === "bundled" ||
    env.BYTECRAFT_MODE === "standalone" ||
    env.BYTECRAFT_MODE === "development"
      ? env.BYTECRAFT_MODE
      : undefined;
  if (!mode)
    throw new ConfigurationError(
      "BYTECRAFT_MODE must be bundled, standalone or development.",
    );

  const endpoint = env.CHIRPSTACK_GRPC_HOST ?? "";
  const upstreamHost = endpointHost(endpoint);
  const tls = env.CHIRPSTACK_GRPC_TLS ?? "true";
  if (tls !== "true" && tls !== "false") {
    throw new ConfigurationError("CHIRPSTACK_GRPC_TLS must be true or false.");
  }
  const caPath = env.CHIRPSTACK_GRPC_CA_FILE;
  const loopback =
    upstreamHost === "127.0.0.1" ||
    upstreamHost === "localhost" ||
    upstreamHost === "::1";
  if (
    tls === "false" &&
    mode !== "bundled" &&
    !(mode === "development" && loopback)
  ) {
    throw new ConfigurationError(
      "Plaintext gRPC requires the bundled network or loopback development.",
    );
  }
  if (tls === "false" && caPath) {
    throw new ConfigurationError("CHIRPSTACK_GRPC_CA_FILE requires TLS.");
  }

  const upstream: ConnectionOptions = {
    endpoint,
    security:
      tls === "false"
        ? { tls: false }
        : { tls: true, ...(caPath && { ca: readCa(caPath) }) },
    timeoutMs: integer(
      env.CHIRPSTACK_RPC_TIMEOUT_MS ?? "5000",
      "CHIRPSTACK_RPC_TIMEOUT_MS",
      100,
      15000,
    ),
    writeTimeoutMs: integer(
      env.CHIRPSTACK_RPC_WRITE_TIMEOUT_MS ?? "10000",
      "CHIRPSTACK_RPC_WRITE_TIMEOUT_MS",
      100,
      30000,
    ),
  };

  const publicOrigin = origin(
    env.BYTECRAFT_PUBLIC_ORIGIN ??
      (mode === "development" ? "http://127.0.0.1:3000" : ""),
  );
  const idleSeconds = integer(
    env.SESSION_IDLE_SECONDS ?? "1800",
    "SESSION_IDLE_SECONDS",
    60,
    86400,
  );
  // Upstream user JWTs expire after 24 h; a session must end before that.
  const maxSeconds = integer(
    env.SESSION_MAX_SECONDS ?? "28800",
    "SESSION_MAX_SECONDS",
    300,
    82800,
  );
  if (idleSeconds > maxSeconds) {
    throw new ConfigurationError(
      "SESSION_IDLE_SECONDS must not exceed SESSION_MAX_SECONDS.",
    );
  }
  const logLevel = env.LOG_LEVEL ?? "info";
  if (!logLevels.includes(logLevel as LogLevel)) {
    throw new ConfigurationError(
      `LOG_LEVEL must be one of ${logLevels.join(", ")}.`,
    );
  }

  // Operator declaration: the upstream [gateway] CA is configured, so
  // GenerateClientCertificate can work (ADR 046). Upstream cannot report it.
  const certificates = env.BYTECRAFT_GATEWAY_CERTIFICATES ?? "false";
  if (certificates !== "true" && certificates !== "false") {
    throw new ConfigurationError(
      "BYTECRAFT_GATEWAY_CERTIFICATES must be true or false.",
    );
  }

  // Operator declaration: the upstream [integration.mqtt.client] CA is
  // configured, so MQTT client certificates can be issued (ADR 056).
  const mqttCertificates = env.BYTECRAFT_MQTT_CERTIFICATES ?? "false";
  if (mqttCertificates !== "true" && mqttCertificates !== "false") {
    throw new ConfigurationError(
      "BYTECRAFT_MQTT_CERTIFICATES must be true or false.",
    );
  }

  const host = env.BYTECRAFT_API_HOST ?? "127.0.0.1";
  if (!isIP(host))
    throw new ConfigurationError("BYTECRAFT_API_HOST must be an IP address.");

  return {
    upstream,
    publicOrigin: publicOrigin.href,
    secureCookie: publicOrigin.secure,
    session: {
      idleMs: idleSeconds * 1000,
      maxMs: maxSeconds * 1000,
      maxSessions: integer(
        env.BYTECRAFT_MAX_SESSIONS ?? "10000",
        "BYTECRAFT_MAX_SESSIONS",
        1,
        100000,
      ),
    },
    trustProxy: trustedProxies(env.BYTECRAFT_TRUST_PROXY ?? ""),
    logLevel: logLevel as LogLevel,
    gatewayCertificates: certificates === "true",
    mqttCertificates: mqttCertificates === "true",
    host,
    port: integer(
      env.BYTECRAFT_API_PORT ?? "3001",
      "BYTECRAFT_API_PORT",
      1,
      65535,
    ),
  };
}
