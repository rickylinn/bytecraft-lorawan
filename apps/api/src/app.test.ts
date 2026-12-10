import { expect, test } from "vitest";
import { createApp } from "./app.ts";

test("the API exposes its service identity", async () => {
  const app = createApp();
  try {
    const response = await app.inject({ method: "GET", url: "/api" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ service: "bytecraft-api" });
  } finally {
    await app.close();
  }
});
