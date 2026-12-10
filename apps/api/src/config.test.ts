import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

const standalone = {
  BYTECRAFT_MODE: "standalone",
  CHIRPSTACK_GRPC_HOST: "chirpstack.example.invalid:443",
};

test("standalone defaults to validated TLS and bounds timeouts", () => {
  expect(loadConfig(standalone).upstream).toEqual({
    endpoint: "chirpstack.example.invalid:443",
    security: { tls: true },
    timeoutMs: 5000,
    writeTimeoutMs: 10000,
  });
  expect(
    loadConfig({ ...standalone, CHIRPSTACK_RPC_WRITE_TIMEOUT_MS: "12000" })
      .upstream.writeTimeoutMs,
  ).toBe(12000);
  expect(() =>
    loadConfig({ ...standalone, CHIRPSTACK_RPC_WRITE_TIMEOUT_MS: "60000" }),
  ).toThrow("CHIRPSTACK_RPC_WRITE_TIMEOUT_MS");
  expect(() =>
    loadConfig({ ...standalone, CHIRPSTACK_RPC_TIMEOUT_MS: "50000" }),
  ).toThrow("CHIRPSTACK_RPC_TIMEOUT_MS");
  expect(() =>
    loadConfig({ ...standalone, CHIRPSTACK_GRPC_CA_FILE: "/invalid/ca.pem" }),
  ).toThrow("CHIRPSTACK_GRPC_CA_FILE");
});

test("rejects credentials and paths in an endpoint, and remote plaintext", () => {
  for (const host of [
    "https://server:443",
    "user@server:443",
    "server:443/path",
    "server:65536",
  ]) {
    expect(() =>
      loadConfig({ ...standalone, CHIRPSTACK_GRPC_HOST: host }),
    ).toThrow("CHIRPSTACK_GRPC_HOST");
  }
  expect(() =>
    loadConfig({ ...standalone, CHIRPSTACK_GRPC_TLS: "false" }),
  ).toThrow("Plaintext");
  expect(
    loadConfig({
      BYTECRAFT_MODE: "development",
      CHIRPSTACK_GRPC_HOST: "[::1]:8080",
      CHIRPSTACK_GRPC_TLS: "false",
    }).upstream.security,
  ).toEqual({ tls: false });
});
