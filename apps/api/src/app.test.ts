import { ChirpStackError } from "@bytecraft/chirpstack-client";
import { expect, test, vi } from "vitest";
import { createApp } from "./app.ts";

test("the foundation endpoint and liveness are independent of upstream", async () => {
  const check = vi.fn();
  const close = vi.fn();
  const app = createApp({ check, close });
  try {
    const api = await app.inject({ method: "GET", url: "/api" });
    expect(api.statusCode).toBe(200);
    expect(api.json()).toEqual({ service: "bytecraft-api" });
    const live = await app.inject({ method: "GET", url: "/health/live" });
    expect(live.statusCode).toBe(200);
    expect(live.json()).toEqual({ status: "alive" });
    expect(check).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
  expect(close).toHaveBeenCalledOnce();
});

test("readiness reflects reachability and hides upstream failures", async () => {
  const check = vi
    .fn()
    .mockRejectedValueOnce(new ChirpStackError(14))
    .mockResolvedValueOnce(undefined);
  const app = createApp({ check, close: vi.fn() });
  try {
    const unavailable = await app.inject("/health/ready");
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ status: "unavailable" });
    expect(unavailable.headers["cache-control"]).toBe("no-store");
    const ready = await app.inject("/health/ready");
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toEqual({ status: "ready" });
  } finally {
    await app.close();
  }
});
