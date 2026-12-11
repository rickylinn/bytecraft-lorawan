// M4 gateway management against the real ChirpStack stack. Write flows run
// on the bundled deployment; @both permission checks also run on standalone.
// Every gateway created here is deleted again: the stack probe expects the
// seeded tenant to hold exactly one gateway afterwards. No physical gateway
// is contacted; IDs are random and never connect.
import { appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  JWT_PATTERN,
  apiCall,
  capture,
  fixture,
  knownSecrets,
  operator,
  recordApiBodies,
  signIn,
} from "./fixture.ts";

const { tenantA, tenantB, users } = fixture;
const base = `/tenants/${tenantA.id}/gateways`;
const api = `/api/v1/tenants/${tenantA.id}/gateways`;
const eui = () => randomBytes(8).toString("hex");
const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });

/** The gateway the fixture seeded in tenant A (its only one). */
async function seeded(page: Page) {
  const response = await apiCall(
    page,
    "GET",
    `${api}?search=lab-${fixture.tag}`,
  );
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as {
    items: { gatewayId: string; name: string }[];
  };
  const gateway = items.find((item) => item.name === `lab-${fixture.tag}`);
  expect(gateway).toBeDefined();
  return gateway!;
}

test("a gateway administrator registers, edits, certifies and deletes a gateway", async ({
  page,
}) => {
  const id = eui();
  const name = `e2e-gw-${fixture.tag}-${id.slice(0, 4)}`;
  const bodies = recordApiBodies(page);
  await signIn(page, users.gatewayAdmin);
  try {
    await nav(page)
      .getByRole("link", { name: "Gateways", exact: true })
      .click();
    await expect(page).toHaveURL(base);
    await expect(
      page.getByRole("link", { name: `lab-${fixture.tag}`, exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Add gateway" }).click();

    // Invalid and duplicate IDs are refused with a reason.
    await page.getByLabel("Gateway ID").fill("0016c001f150081g");
    await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
    await page.getByRole("button", { name: "Add gateway" }).click();
    await expect(page.getByText("Use 16 hexadecimal digits")).toBeVisible();
    await page.getByLabel("Gateway ID").fill((await seeded(page)).gatewayId);
    await page.getByRole("button", { name: "Add gateway" }).click();
    await expect(
      page.getByText("This gateway ID is already registered"),
    ).toBeVisible();

    await page.getByLabel("Gateway ID").fill(id.toUpperCase());
    await page
      .getByLabel("Description")
      .fill("Registered by the browser suite.");
    await page.getByLabel("Set a location").click();
    await page.getByLabel("Latitude (°)").fill("1.2903");
    await page.getByLabel("Longitude (°)").fill("103.852");
    await page.getByLabel("Altitude (m)").fill("15");
    await page.getByRole("button", { name: "Add tag" }).click();
    await page.getByLabel("Tag 1 key").fill("site");
    await page.getByLabel("Tag 1 value").fill("north");
    await capture(page, "gateway-create");
    await page.getByRole("button", { name: "Add gateway" }).click();

    // The ID is stored in lower case; ChirpStack has never heard from it.
    await expect(page).toHaveURL(`${base}/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByText("Never seen").first()).toBeVisible();
    await expect(
      page.getByText("ChirpStack has not heard from this gateway."),
    ).toBeVisible();
    await expect(page.getByText("1.2903, 103.852 · 15 m")).toBeVisible();
    await expect(
      page.getByText("The gateway has not reported any metadata."),
    ).toBeVisible();
    await expect(page.getByText("packets per hour").first()).toBeVisible();
    await expect(
      page.getByText("Nothing reported in this period.").first(),
    ).toBeVisible();
    await page.getByRole("button", { name: "31 days" }).click();
    await expect(page.getByText("packets per day").first()).toBeVisible();
    await expect(page.getByText("% per minute").first()).toBeVisible();
    await capture(page, "gateway-detail");

    await page.getByRole("link", { name: "Edit" }).click();
    await expect(page.getByLabel("Gateway ID")).toHaveValue(id);
    await page.getByLabel("Set a location").click();
    await page.getByLabel("Stats interval (seconds)").fill("60");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page).toHaveURL(`${base}/${id}`);
    await expect(page.getByText("60 s")).toBeVisible();
    await expect(page.getByText("Not set")).toBeVisible();

    // Certificate: shown once, never cached, never stored by the browser.
    await page.getByRole("button", { name: "Client certificate" }).click();
    const issued = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/gateways/${id}/certificate`) &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Issue certificate" }).click();
    const response = await issued;
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("no-store");
    const key = await page
      .getByLabel("Private key", { exact: true })
      .inputValue();
    expect(key).toContain("BEGIN PRIVATE KEY");
    // Record the key body so the stack's log scan can prove it never leaked.
    const body = key
      .split("\n")
      .filter((line) => line && !line.startsWith("-----"));
    appendFileSync(
      `${process.env.BYTECRAFT_M1_LAB_DIR}/issued-keys`,
      body.join("\n") + "\n",
      { mode: 0o600 },
    );
    await page.getByRole("button", { name: "I have saved the key" }).click();
    await expect(page.getByLabel("Private key", { exact: true })).toHaveCount(
      0,
    );
    const storage = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    for (const line of body) expect(storage).not.toContain(line);

    // Search finds it by name; delete requires the typed ID.
    await page
      .getByRole("link", { name: "Gateways", exact: true })
      .first()
      .click();
    await page.getByLabel("Search gateways").fill(name);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    await expect(page.getByText(/Showing 1–1 of 1/)).toBeVisible();
    await page.getByRole("link", { name, exact: true }).click();
    await page.getByRole("button", { name: "Delete" }).click();
    const confirm = page.getByRole("button", { name: "Delete gateway" });
    await expect(confirm).toBeDisabled();
    await page.getByLabel(/Type .* to confirm/).fill(id);
    await confirm.click();
    await expect(page).toHaveURL(base);
    expect((await apiCall(page, "GET", `${api}/${id}`)).status()).toBe(403);

    for (const text of bodies) {
      expect(text).not.toMatch(JWT_PATTERN);
      for (const secret of knownSecrets) expect(text).not.toContain(secret);
    }
  } finally {
    await apiCall(page, "DELETE", `${api}/${id}`);
  }
});

test("a tenant administrator pages and sorts the gateway list", async ({
  page,
}) => {
  await signIn(page, users.tenantAdmin);
  const prefix = `e2e-page-${fixture.tag}-${randomBytes(2).toString("hex")}`;
  const ids: string[] = [];
  try {
    for (let index = 0; index < 26; index += 1) {
      const id = eui();
      const response = await apiCall(page, "POST", api, {
        gatewayId: id,
        name: `${prefix}-${String(index).padStart(2, "0")}`,
        description: "",
        location: null,
        tags: {},
        statsInterval: 30,
        downlinkPriority: 10,
      });
      expect(response.status()).toBe(201);
      ids.push(id);
    }
    await page.goto(`${base}?q=${prefix}`);
    await expect(page.getByText("Showing 1–25 of 26")).toBeVisible();
    await expect(
      page.getByRole("link", { name: `${prefix}-00` }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Showing 26–26 of 26")).toBeVisible();
    await expect(
      page.getByRole("link", { name: `${prefix}-25` }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Previous" }).click();
    await page.getByRole("button", { name: /^Name/ }).click();
    await expect(
      page.getByRole("columnheader", { name: /Name/ }),
    ).toHaveAttribute("aria-sort", "descending");
    await expect(
      page.getByRole("link", { name: `${prefix}-25` }),
    ).toBeVisible();
    await capture(page, "gateway-list");

    // Invalid list parameters are refused by the API, not passed upstream.
    expect((await apiCall(page, "GET", `${api}?limit=500`)).status()).toBe(400);
  } finally {
    for (const id of ids) await apiCall(page, "DELETE", `${api}/${id}`);
  }
});

test("a global administrator cannot reach another tenant's gateway through this tenant @both", async ({
  page,
}) => {
  await signIn(page, operator);
  const response = await apiCall(
    page,
    "GET",
    `/api/v1/tenants/${tenantB.id}/gateways`,
  );
  expect(response.status()).toBe(200);
  const foreign = (
    (await response.json()) as { items: { gatewayId: string }[] }
  ).items[0]!.gatewayId;
  // The upstream would answer (global admin); ByteCraft checks the tenant.
  expect(
    (
      await apiCall(
        page,
        "GET",
        `/api/v1/tenants/${tenantB.id}/gateways/${foreign}`,
      )
    ).status(),
  ).toBe(200);
  for (const [method, suffix] of [
    ["GET", ""],
    ["PATCH", ""],
    ["DELETE", ""],
    ["GET", "/metrics"],
    ["POST", "/certificate"],
  ] as const) {
    const result = await apiCall(
      page,
      method,
      `${api}/${foreign}${suffix}`,
      method === "PATCH" ? { name: "hijacked" } : undefined,
    );
    expect(result.status()).toBe(404);
  }
  await page.goto(`${base}/${foreign}`);
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
});

test("a read-only tenant user sees gateways but cannot change them @both", async ({
  page,
}) => {
  await signIn(page, users.regular);
  const gateway = await seeded(page);
  await nav(page).getByRole("link", { name: "Gateways", exact: true }).click();
  await expect(page.getByRole("link", { name: "Add gateway" })).toHaveCount(0);
  await page.getByRole("link", { name: gateway.name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    gateway.name,
  );
  await expect(page.getByText("Received").first()).toBeVisible();
  for (const label of ["Edit", "Delete", "Client certificate"]) {
    await expect(page.getByRole("button", { name: label })).toHaveCount(0);
    await expect(page.getByRole("link", { name: label })).toHaveCount(0);
  }
  await page.goto(`${base}/new`);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();

  // ChirpStack itself refuses the writes, whatever the UI shows.
  const create = await apiCall(page, "POST", api, {
    gatewayId: eui(),
    name: "not allowed",
    description: "",
    location: null,
    tags: {},
    statsInterval: 30,
    downlinkPriority: 10,
  });
  expect(create.status()).toBe(403);
  expect(
    (
      await apiCall(page, "PATCH", `${api}/${gateway.gatewayId}`, { name: "x" })
    ).status(),
  ).toBe(403);
  expect(
    (await apiCall(page, "DELETE", `${api}/${gateway.gatewayId}`)).status(),
  ).toBe(403);
  expect(
    (
      await apiCall(page, "POST", `${api}/${gateway.gatewayId}/certificate`)
    ).status(),
  ).toBe(403);

  // Another tenant is invisible.
  expect(
    (
      await apiCall(page, "GET", `/api/v1/tenants/${tenantB.id}/gateways`)
    ).status(),
  ).toBe(403);
  await page.goto(`/tenants/${tenantB.id}/gateways`);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
});

test("a member of another tenant cannot read this tenant's gateways @both", async ({
  page,
}) => {
  await signIn(page, users.other);
  expect((await apiCall(page, "GET", api)).status()).toBe(403);
  await page.goto(base);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
});
