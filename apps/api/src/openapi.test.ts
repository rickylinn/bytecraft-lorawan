import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createApp, testOptions } from "./app.ts";
import type { Upstream } from "./app.ts";
import { apiRoutes, renderOpenApi } from "./openapi.ts";

test("every /api/v1 route is documented and every documented route exists", async () => {
  const app = createApp(
    { close: () => undefined } as unknown as Upstream,
    testOptions,
  );
  try {
    await app.ready();
    const registered = app.bytecraftRoutes
      .filter(
        (route) =>
          route.startsWith("GET /api/v1") || route.startsWith("POST /api/v1"),
      )
      .sort();
    const documented = apiRoutes
      .map(
        (route) =>
          `${route.method.toUpperCase()} ${route.path.replace(/\{(\w+)\}/g, ":$1")}`,
      )
      .sort();
    expect(registered).toEqual(documented);
  } finally {
    await app.close();
  }
});

test("docs/openapi.json is current (run pnpm --filter @bytecraft/api openapi)", () => {
  const committed = readFileSync(
    new URL("../../../docs/openapi.json", import.meta.url),
    "utf8",
  );
  expect(committed).toBe(renderOpenApi());
});
