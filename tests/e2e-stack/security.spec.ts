// M10 security regression: the remaining SECURITY.md negative tests that run
// through the browser against the real upstream.
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { apiCall, fixture, operator, signIn, unique } from "./fixture.ts";

const { tenantA } = fixture;
const applications = `/api/v1/tenants/${tenantA.id}/applications`;

test("@both markup in names and descriptions is shown as text, never run", async ({
  page,
}) => {
  await signIn(page, operator);
  const name = `xss-${unique()} <img src=x onerror="globalThis.__bytecraftXss=1">`;
  const description = `<script>globalThis.__bytecraftXss=2</script>`;
  const created = await apiCall(page, "POST", applications, {
    name,
    description,
    tags: { "<b>key</b>": "<svg onload=globalThis.__bytecraftXss=3>" },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  try {
    await page.goto(`/tenants/${tenantA.id}/applications`);
    await expect(page.getByText(name)).toBeVisible();
    await page.goto(`/tenants/${tenantA.id}/applications/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByText(description)).toBeVisible();
    await page.goto(`/tenants/${tenantA.id}/applications/${id}/edit`);
    await expect(page.getByLabel("Description")).toHaveValue(description);
    expect(
      await page.evaluate(
        () => (globalThis as Record<string, unknown>).__bytecraftXss,
      ),
    ).toBeUndefined();
    expect(await page.locator("img[src='x'], svg[onload]").count()).toBe(0);
  } finally {
    expect(
      (await apiCall(page, "DELETE", `${applications}/${id}`)).status(),
    ).toBe(204);
  }
});

test("@both a member removed mid-session loses the tenant at once", async ({
  page,
  browser,
}) => {
  await signIn(page, operator);
  const email = `m10-${fixture.tag}-${unique()}@example.invalid`;
  const password = randomBytes(18).toString("base64url");
  const created = await apiCall(page, "POST", "/api/v1/users", {
    email,
    password,
    note: "",
    isAdmin: false,
    isActive: true,
  });
  expect(created.status()).toBe(201);
  const { id: userId } = (await created.json()) as { id: string };
  const member = await browser.newContext();
  try {
    const added = await apiCall(
      page,
      "POST",
      `/api/v1/tenants/${tenantA.id}/users`,
      {
        email,
        isAdmin: false,
        isDeviceAdmin: false,
        isGatewayAdmin: false,
        applications: [],
        deviceProfiles: [],
      },
    );
    expect(added.status()).toBe(204);

    const view = await member.newPage();
    await signIn(view, { email, password });
    await view.goto(`/tenants/${tenantA.id}/gateways`);
    await expect(
      view.getByRole("heading", { level: 1, name: "Gateways" }),
    ).toBeVisible();
    expect(
      (
        await view.request.get(`/api/v1/tenants/${tenantA.id}/gateways`)
      ).status(),
    ).toBe(200);

    const removed = await apiCall(
      page,
      "DELETE",
      `/api/v1/tenants/${tenantA.id}/users/${userId}`,
    );
    expect(removed.status()).toBe(204);

    // The same session, without signing in again, is refused immediately.
    expect([403, 404]).toContain(
      (
        await view.request.get(`/api/v1/tenants/${tenantA.id}/gateways`)
      ).status(),
    );
    await view.reload();
    await expect(view.getByText("Access denied")).toBeVisible();
    const me = await (await view.request.get("/api/v1/auth/me")).json();
    expect(JSON.stringify(me)).not.toContain(tenantA.id);
  } finally {
    await member.close();
    expect(
      (await apiCall(page, "DELETE", `/api/v1/users/${userId}`)).status(),
    ).toBe(204);
  }
});

test("@both the browser keeps no credentials or data in storage", async ({
  page,
}) => {
  await signIn(page, operator);
  const { foreignDevice, tenantB } = fixture;
  await page.goto(
    `/tenants/${tenantB.id}/applications/${foreignDevice.applicationId}/devices/${foreignDevice.devEui}`,
  );
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const stored = await page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    cookies: document.cookie,
    databases: (await indexedDB.databases()).map((d) => d.name),
    caches: "caches" in globalThis ? await caches.keys() : [],
  }));
  // This flow never changes accent, motion or layout. The cookie is HttpOnly.
  expect(stored.local.filter((key) => key !== "bytecraft.theme")).toEqual([]);
  expect(stored).toMatchObject({
    session: [],
    cookies: "",
    databases: [],
    caches: [],
  });
});
