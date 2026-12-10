import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

const standalone = {
  BYTECRAFT_MODE: "standalone",
  CHIRPSTACK_GRPC_HOST: "chirpstack.example.invalid:443",
  BYTECRAFT_PUBLIC_ORIGIN: "https://lorawan.example.invalid",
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

test("the public origin decides cookie security and rejects remote HTTP", () => {
  expect(loadConfig(standalone)).toMatchObject({
    publicOrigin: "https://lorawan.example.invalid",
    secureCookie: true,
  });
  expect(
    loadConfig({
      ...standalone,
      BYTECRAFT_PUBLIC_ORIGIN: "http://127.0.0.1:3000",
    }).secureCookie,
  ).toBe(false);
  for (const origin of [
    "",
    "http://lorawan.example.invalid",
    "https://lorawan.example.invalid/app",
    "https://user:pass@lorawan.example.invalid",
    "javascript:alert(1)",
  ]) {
    expect(() =>
      loadConfig({ ...standalone, BYTECRAFT_PUBLIC_ORIGIN: origin }),
    ).toThrow("BYTECRAFT_PUBLIC_ORIGIN");
  }
});

test("session lifetimes stay within the upstream token lifetime", () => {
  expect(loadConfig(standalone).session).toEqual({
    idleMs: 1_800_000,
    maxMs: 28_800_000,
    maxSessions: 10000,
  });
  expect(() =>
    loadConfig({ ...standalone, SESSION_MAX_SECONDS: "86400" }),
  ).toThrow("SESSION_MAX_SECONDS");
  expect(() =>
    loadConfig({
      ...standalone,
      SESSION_IDLE_SECONDS: "7200",
      SESSION_MAX_SECONDS: "3600",
    }),
  ).toThrow("SESSION_IDLE_SECONDS");
});

test("proxy trust accepts only addresses, ranges and known keywords", () => {
  expect(
    loadConfig({
      ...standalone,
      BYTECRAFT_TRUST_PROXY: "uniquelocal, 10.0.0.0/8",
    }).trustProxy,
  ).toEqual(["uniquelocal", "10.0.0.0/8"]);
  for (const value of ["*", "true", "10.0.0.0/40", "example.invalid"]) {
    expect(() =>
      loadConfig({ ...standalone, BYTECRAFT_TRUST_PROXY: value }),
    ).toThrow("BYTECRAFT_TRUST_PROXY");
  }
});
