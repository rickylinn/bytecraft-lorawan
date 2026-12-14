import { expect, test } from "@playwright/test";
import {
  JWT_PATTERN,
  capture,
  fixture,
  knownSecrets,
  operator,
  recordApiBodies,
  signIn,
  signOut,
} from "./fixture.ts";

const { tenantA, tenantB, users } = fixture;

test("@both invalid credentials show a generic error and set no cookie", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email or username").fill(users.regular.email);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "The email or password is incorrect.",
  );
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  expect(await context.cookies()).toEqual([]);
  await capture(page, "login-error");
});

test("@both a tenant admin lands on their tenant and no credential reaches the browser", async ({
  page,
  context,
}) => {
  const bodies = recordApiBodies(page);
  await signIn(page, users.tenantAdmin);
  await expect(page).toHaveURL(`/tenants/${tenantA.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    tenantA.name,
  );
  await expect(page.getByText("Tenant administrator").first()).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Overview" })).toBeVisible();
  for (const name of [
    "Tenants",
    "Regions",
    "Profile library",
    "Network dashboard",
  ]) {
    await expect(nav.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
  await page.getByRole("button", { name: `Tenant ${tenantA.name}` }).click();
  await expect(
    page.getByRole("menuitem", { name: tenantA.name }),
  ).toBeVisible();
  await expect(page.getByRole("menuitem", { name: tenantB.name })).toHaveCount(
    0,
  );
  await page.keyboard.press("Escape");

  const cookies = await context.cookies();
  expect(cookies).toHaveLength(1);
  expect(cookies[0]).toMatchObject({
    name: "bytecraft_session",
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
  });
  expect(await page.evaluate(() => document.cookie)).toBe("");
  const storage = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }));
  expect(storage.session).toEqual([]);
  expect(storage.local.filter((key) => key !== "bytecraft.theme")).toEqual([]);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    tenantA.name,
  );
  for (const body of bodies) {
    expect(body).not.toMatch(JWT_PATTERN);
    for (const secret of knownSecrets) expect(body).not.toContain(secret);
  }
  expect(bodies.length).toBeGreaterThan(2);
});

test("@both a regular user cannot reach another tenant by URL or API", async ({
  page,
}) => {
  await signIn(page, users.regular);
  await expect(page).toHaveURL(`/tenants/${tenantA.id}`);
  await expect(page.getByText("Tenant user").first()).toBeVisible();
  await expect(
    page.getByText("Create and edit gateways: not allowed"),
  ).toBeVisible();

  await page.goto(`/tenants/${tenantB.id}`);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
  await expect(page.getByText(tenantB.name)).toHaveCount(0);

  const direct = await page.request.get(`/api/v1/tenants/${tenantB.id}`);
  expect(direct.status()).toBe(403);
  expect((await direct.json()).error.code).toBe("ACCESS_DENIED");

  const list = await page.request.get("/api/v1/tenants?limit=100");
  expect((await list.json()).items.map((t: { id: string }) => t.id)).toEqual([
    tenantA.id,
  ]);
  // The session survives a denial: Profile is still valid.
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(200);
});

test("@both a global administrator can browse every tenant", async ({
  page,
}) => {
  await signIn(page, operator);
  // Global administrators land on the M8 network dashboard.
  await expect(page).toHaveURL("/dashboard");
  const network = page.getByRole("navigation", { name: "Main" });
  await expect(network.getByText("Network", { exact: true })).toBeVisible();
  await network.getByRole("link", { name: "Tenants", exact: true }).click();
  await expect(page).toHaveURL("/tenants");
  await expect(
    page.getByText("All tenants on this ChirpStack server."),
  ).toBeVisible();
  await page.getByLabel("Search tenants").fill(`lab-${fixture.tag}`);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(`/tenants?q=lab-${fixture.tag}`);
  const table = page.getByRole("region", { name: "Tenants" });
  await expect(table.getByRole("link", { name: tenantA.name })).toBeVisible();
  await expect(table.getByRole("link", { name: tenantB.name })).toBeVisible();
  // Upstream filtered by name: the default tenant is no longer listed.
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(page.getByText("Showing 1–2 of 2")).toBeVisible();
  await capture(page, "tenants-admin");
  await table.getByRole("link", { name: tenantB.name }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    tenantB.name,
  );
  await expect(page.getByText("Global administrator").first()).toBeVisible();

  // Switching identity in the same browser keeps none of the admin's data.
  await signOut(page);
  await signIn(page, users.regular);
  await page.goto("/tenants");
  await expect(
    page.getByRole("region", { name: "Tenants" }).getByRole("link"),
  ).toHaveText([tenantA.name]);
  await page
    .getByRole("button", { name: /Tenant/ })
    .first()
    .click();
  await expect(page.getByRole("menuitem", { name: tenantB.name })).toHaveCount(
    0,
  );
});

test("@both logout ends the session and the old cookie cannot be replayed", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page, users.other);
  await expect(page).toHaveURL(`/tenants/${tenantB.id}`);
  const [cookie] = await context.cookies();
  await signOut(page);
  expect(await context.cookies()).toEqual([]);

  const replay = await browser.newContext({
    baseURL: test.info().project.use.baseURL!,
  });
  try {
    await replay.addCookies([cookie!]);
    const me = await replay.request.get("/api/v1/auth/me");
    expect(me.status()).toBe(401);
  } finally {
    await replay.close();
  }

  await page.goto(`/tenants/${tenantB.id}`);
  await expect(page).toHaveURL(
    `/login?next=${encodeURIComponent(`/tenants/${tenantB.id}`)}`,
  );
});

test("@both writes need the session CSRF token and a same-origin request", async ({
  page,
}) => {
  await signIn(page, users.regular);
  const body = { currentPassword: "x", newPassword: "y" };
  const noToken = await page.request.post("/api/v1/auth/password", {
    data: body,
  });
  expect(noToken.status()).toBe(403);
  expect((await noToken.json()).error.code).toBe("CSRF_REJECTED");
  const foreign = await page.request.post("/api/v1/auth/logout", {
    headers: { origin: "https://evil.invalid" },
  });
  expect(foreign.status()).toBe(403);
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(200);
});

test("@both theme preference persists and the shell works on a phone", async ({
  page,
}) => {
  await signIn(page, users.regular);
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await capture(page, "tenant-overview-dark");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await page.getByRole("button", { name: "Open navigation" }).click();
  const drawer = page.getByRole("dialog", { name: "Navigation" });
  await expect(drawer.getByRole("link", { name: "Overview" })).toBeVisible();
  await capture(page, "mobile-drawer");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Open navigation" }),
  ).toBeFocused();
});

test("password change re-authenticates and takes effect upstream", async ({
  page,
}) => {
  const next = `${users.password.password}-rotated`;
  await signIn(page, users.password);
  await page.goto("/account");
  await page.getByLabel("Current password").fill("wrong-current");
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Confirm new password").fill(next);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "The current password is incorrect.",
  );

  await page.getByLabel("Current password").fill(users.password.password);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed.")).toBeVisible();
  await signOut(page);

  await page.getByLabel("Email or username").fill(users.password.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(users.password.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "The email or password is incorrect.",
  );
  await signIn(page, { email: users.password.email, password: next });
  await expect(page).toHaveURL(`/tenants/${tenantA.id}`);
});
