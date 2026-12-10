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

  const host = env.BYTECRAFT_API_HOST ?? "127.0.0.1";
  if (!isIP(host))
    throw new ConfigurationError("BYTECRAFT_API_HOST must be an IP address.");

  return {
    upstream,
    host,
    port: integer(
      env.BYTECRAFT_API_PORT ?? "3001",
      "BYTECRAFT_API_PORT",
      1,
      65535,
    ),
  };
}
