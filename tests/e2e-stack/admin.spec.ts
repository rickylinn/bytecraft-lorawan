// M3 administration against the real ChirpStack stack. Write flows run on the
// bundled deployment; @both permission checks also run on standalone.
import { expect, test } from "@playwright/test";
import {
  JWT_PATTERN,
  apiCall,
  capture,
  fixture,
  operator,
  signIn,
  unique,
} from "./fixture.ts";

const { tenantA, tenantB, users } = fixture;
const nav = (page: import("@playwright/test").Page) =>
  page.getByRole("navigation", { name: "Main" });

test("a global administrator creates, edits, staffs and deletes a tenant", async ({
  page,
  context,
}) => {
  const name = `e2e-${fixture.tag}-${unique()}`;
  await signIn(page, operator);
  await page.goto("/tenants");
  await page.getByRole("link", { name: "Create tenant" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByLabel("Device limit").fill("10");
  await page.getByRole("button", { name: "Add prefix" }).click();
  await page.getByLabel("DevAddr prefix 1").fill("zz");
  await page.getByRole("button", { name: "Create tenant" }).click();
  await expect(page.getByText("Use 8 hex digits and a length")).toBeVisible();
  await page.getByLabel("DevAddr prefix 1").fill("01000000/8");
  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByLabel("Tag 1 key").fill("site");
  await page.getByLabel("Tag 1 value").fill("lab");
  await capture(page, "tenant-create");
  await page.getByRole("button", { name: "Create tenant" }).click();

  await expect(page).toHaveURL(/\/tenants\/[0-9a-f-]{36}$/);
  const tenantId = page.url().split("/").pop()!;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(page.getByText("01000000/8")).toBeVisible();
  await expect(page.getByText("site=lab")).toBeVisible();

  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Description").fill("Edited from the browser suite.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(`/tenants/${tenantId}`);
  await expect(page.getByText("Edited from the browser suite.")).toBeVisible();
  await expect(page.getByText("10", { exact: true })).toBeVisible();

  // Tenant API key: token shown once, never listed, revocable.
  await nav(page).getByRole("link", { name: "Tenant API keys" }).click();
  await page.getByRole("button", { name: "Create API key" }).click();
  await page
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("browser-suite");
  await page.getByRole("button", { name: "Create key" }).click();
  const token = await page
    .getByLabel("API token", { exact: true })
    .inputValue();
  expect(token).toMatch(JWT_PATTERN);
  await capture(page, "api-key-created");
  await page.getByRole("button", { name: "I have copied the token" }).click();
  const row = page.getByRole("row", { name: /browser-suite/ });
  await expect(row).toBeVisible();
  expect(await page.content()).not.toContain(token);
  const storage = await page.evaluate(() =>
    JSON.stringify({ ...localStorage, ...sessionStorage }),
  );
  expect(storage).not.toContain(token);
  expect(JSON.stringify(await context.cookies())).not.toContain(token);
  await row.getByRole("button", { name: /Revoke/ }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Revoke key" })
    .click();
  await expect(row).toHaveCount(0);

  // Add an existing account as gateway administrator.
  await nav(page).getByRole("link", { name: "Tenant users" }).click();
  await page.getByRole("button", { name: "Add member" }).click();
  const dialog = page.getByRole("dialog", { name: "Add an existing user" });
  await dialog.getByLabel("Email address").fill(users.spare.email);
  await dialog.getByLabel("Gateway administrator").check();
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("row", { name: new RegExp(users.spare.email) }),
  ).toContainText("Gateway administrator");

  // Delete with the typed-name confirmation.
  await nav(page).getByRole("link", { name: "Overview" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  const confirm = page.getByRole("alertdialog");
  const remove = confirm.getByRole("button", { name: "Delete tenant" });
  await expect(remove).toBeDisabled();
  await confirm.getByLabel(/to confirm/).fill(name);
  await remove.click();
  await expect(page).toHaveURL("/tenants");
  expect((await page.request.get(`/api/v1/tenants/${tenantId}`)).status()).toBe(
    404,
  );
});

test("a global administrator creates a user, sets a password and deletes the user", async ({
  page,
  playwright,
}) => {
  const email = `e2e-${unique()}-${fixture.tag}@example.invalid`;
  const first = `first-${unique()}${unique()}`;
  const second = `second-${unique()}${unique()}`;
  await signIn(page, operator);
  await nav(page).getByRole("link", { name: "Users" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Users");
  await page.getByRole("link", { name: "Create user" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Initial password").fill(first);
  await page.getByLabel("Confirm password").fill("mismatch");
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByText("The passwords do not match.")).toBeVisible();
  await page.getByLabel("Confirm password").fill(first);
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(email);

  await page
    .getByRole("textbox", { name: "New password", exact: true })
    .fill(second);
  await page.getByLabel("Confirm new password").fill(second);
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByText("Password updated.")).toBeVisible();

  const origin = new URL(page.url()).origin;
  const fresh = await playwright.request.newContext({ baseURL: origin });
  try {
    const login = (password: string) =>
      fresh.post("/api/v1/auth/login", {
        headers: { origin },
        data: { email, password },
      });
    expect((await login(first)).status()).toBe(401);
    const ok = await login(second);
    expect(ok.status()).toBe(200);
    expect((await ok.json()).tenants).toEqual([]);
  } finally {
    await fresh.dispose();
  }

  await page.getByRole("button", { name: "Delete user" }).click();
  const confirm = page.getByRole("alertdialog");
  await confirm.getByLabel(/to confirm/).fill(email);
  await confirm.getByRole("button", { name: "Delete user" }).click();
  await expect(page).toHaveURL("/admin/users");
});

test("a tenant administrator manages members of their own tenant", async ({
  page,
}) => {
  await signIn(page, users.tenantAdmin);
  await expect(
    nav(page).getByRole("link", { name: "Tenant users" }),
  ).toBeVisible();
  await expect(
    nav(page).getByRole("link", { name: "Users", exact: true }),
  ).toHaveCount(0);
  await nav(page).getByRole("link", { name: "Tenant users" }).click();

  await page.getByRole("button", { name: "Add member" }).click();
  const dialog = page.getByRole("dialog", { name: "Add an existing user" });
  await dialog
    .getByLabel("Email address")
    .fill(`nobody-${unique()}@example.invalid`);
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "No ChirpStack user has this email address.",
  );
  await dialog.getByLabel("Email address").fill(users.spare.email);
  await dialog.getByLabel("Gateway administrator").check();
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("link", { name: users.spare.email }).click();
  await expect(page.getByLabel("Gateway administrator")).toBeChecked();
  // v4.20.2 cannot report a member's application links (ADR 042).
  await expect(
    page.getByText("cannot report which applications this member is linked to"),
  ).toBeVisible();
  await page.getByLabel("Gateway administrator").uncheck();
  await page.getByLabel("Device administrator").check();
  await capture(page, "member-permissions");
  await page.getByRole("button", { name: "Save permissions" }).click();
  await expect(page.getByText("Permissions saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Device administrator")).toBeChecked();
  await expect(page.getByLabel("Gateway administrator")).not.toBeChecked();

  await page.getByRole("button", { name: "Remove from tenant" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove member" })
    .click();
  await expect(page).toHaveURL(`/tenants/${tenantA.id}/users`);
  await expect(page.getByRole("link", { name: users.spare.email })).toHaveCount(
    0,
  );
});

test("@both a regular member sees members read-only and cannot administer", async ({
  page,
}) => {
  await signIn(page, users.regular);
  await expect(
    nav(page).getByRole("link", { name: "Tenant users" }),
  ).toHaveCount(0);
  await page.goto(`/tenants/${tenantA.id}/users`);
  await expect(
    page.getByRole("link", { name: users.tenantAdmin.email }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add member" })).toHaveCount(0);
  await page.goto(`/tenants/${tenantA.id}/api-keys`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Tenant API keys",
  );
  await expect(
    page.getByRole("button", { name: "Create API key" }),
  ).toHaveCount(0);
  await page.goto("/admin/users");
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();

  for (const [method, path, data] of [
    [
      "POST",
      `/api/v1/tenants/${tenantA.id}/users`,
      {
        email: users.spare.email,
        isAdmin: true,
        isDeviceAdmin: false,
        isGatewayAdmin: false,
        applications: [],
        deviceProfiles: [],
      },
    ],
    [
      "POST",
      `/api/v1/tenants/${tenantA.id}/api-keys`,
      { name: "nope", isReadOnly: false },
    ],
    ["GET", "/api/v1/users", undefined],
    [
      "POST",
      "/api/v1/tenants",
      {
        name: "nope",
        description: "",
        canHaveGateways: false,
        privateGatewaysUp: false,
        privateGatewaysDown: false,
        maxGatewayCount: 0,
        maxDeviceCount: 0,
        tags: {},
        devAddrPrefixes: [],
      },
    ],
  ] as const) {
    const response = await apiCall(page, method, path, data);
    expect(response.status(), `${method} ${path}`).toBe(403);
    expect((await response.json()).error.code).toBe("ACCESS_DENIED");
  }
});

test("@both a tenant administrator cannot administer another tenant", async ({
  page,
}) => {
  await signIn(page, users.tenantAdmin);
  await page.goto(`/tenants/${tenantB.id}/users`);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
  await page.goto(`/tenants/${tenantB.id}/api-keys`);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
  const key = await apiCall(
    page,
    "POST",
    `/api/v1/tenants/${tenantB.id}/api-keys`,
    { name: "nope", isReadOnly: true },
  );
  expect(key.status()).toBe(403);
  const member = await apiCall(
    page,
    "DELETE",
    `/api/v1/tenants/${tenantB.id}/users/${"00000000-0000-4000-8000-000000000000"}`,
  );
  expect(member.status()).toBe(403);
  const globalKeys = await apiCall(page, "GET", "/api/v1/api-keys");
  expect(globalKeys.status()).toBe(403);
});
