// Source-level smoke: built web + API without a ChirpStack upstream.
// Real-upstream browser flows live in tests/e2e-stack and run in test-stack.sh.
import { expect, test } from "@playwright/test";

test("signed-out visitors land on the login page", async ({ page }) => {
  await page.goto("/tenants");
  await expect(page).toHaveURL(/\/login\?next=%2Ftenants$/);
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await expect(page.getByLabel("Email or username")).toBeFocused();
});

test("the API is same-origin and blocks unauthenticated and cross-site use", async ({
  page,
}) => {
  const service = await page.request.get("/api");
  expect(await service.json()).toEqual({ service: "bytecraft-api" });

  const me = await page.request.get("/api/v1/auth/me");
  expect(me.status()).toBe(401);
  expect(me.headers()["cache-control"]).toBe("no-store");
  expect((await me.json()).error.code).toBe("AUTH_REQUIRED");

  const forged = await page.request.post("/api/v1/auth/login", {
    headers: { origin: "https://evil.invalid" },
    data: { email: "a", password: "b" },
  });
  expect(forged.status()).toBe(403);
  expect((await forged.json()).error.code).toBe("CSRF_REJECTED");
});
