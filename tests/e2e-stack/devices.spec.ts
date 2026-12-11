import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  apiCall,
  fixture,
  operator,
  recordApiBodies,
  signIn,
  unique,
} from "./fixture.js";

const app = `/tenants/${fixture.tenantA.id}/applications/${fixture.scopedApplication.id}`;
const list = `${app}/devices`;
const apiList = `/api/v1${list}`;
const ack = { confirm: true };
const deviceId = () => randomBytes(8).toString("hex");

function secret(bytes = 16) {
  const value = randomBytes(bytes).toString("hex");
  appendFileSync(
    `${process.env.BYTECRAFT_M1_LAB_DIR}/device-secrets`,
    `${value}\n`,
    { mode: 0o600 },
  );
  return value;
}

async function register(
  page: Page,
  eui: string,
  name: string,
  profile = fixture.profile.id,
) {
  const result = await apiCall(page, "POST", apiList, {
    name,
    devEui: eui,
    deviceProfileId: profile,
    isDisabled: true,
    skipFcntCheck: false,
    joinEui: "",
    description: "",
    tags: {},
    variables: {},
  });
  expect(result.status()).toBe(201);
}

async function confirm(page: Page, label: string, eui?: string) {
  const dialog = page.getByRole("alertdialog");
  if (eui) await dialog.getByRole("textbox").fill(eui);
  await dialog.getByRole("button", { name: label, exact: true }).click();
}

test("@both scoped writer registers, filters, edits, bulk-disables and deletes devices", async ({
  page,
}) => {
  const eui = deviceId();
  const other = deviceId();
  const title = `M7 temperature ${unique()}`;
  const tag = unique();
  const variable = secret(18);
  await signIn(page, fixture.users.scopedWriter);
  await page.goto(app);
  await page.getByRole("link", { name: "Devices", exact: true }).click();
  await page.getByRole("link", { name: "Register device" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(title);
  const identifier = page.getByLabel("DevEUI");
  await identifier.fill("invalid");
  expect(
    await identifier.evaluate(
      (input: HTMLInputElement) => input.validity.valid,
    ),
  ).toBe(false);
  await page.getByRole("button", { name: "Import provisioning code" }).click();
  await page
    .getByLabel("Provisioning code", { exact: true })
    .fill(`LW:D0:0102030405060708:${eui.toUpperCase()}:FDE90065`);
  await page.getByRole("button", { name: "Use provisioning code" }).click();
  await expect(identifier).toHaveValue(eui);
  await expect(page.getByLabel("JoinEUI")).toHaveValue("0102030405060708");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Identifiers and catalog profile imported." }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Profile library" })
    .selectOption("tenant");
  await page
    .getByRole("combobox", { name: "Device profile", exact: true })
    .selectOption(fixture.profile.id);
  await page.getByLabel("Disable device").check();
  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByLabel("Tag 1 name").fill("location");
  await page.getByLabel("Tag 1 value").fill(tag);
  await page.getByRole("button", { name: "Add variable" }).click();
  await page.getByLabel("Variable 1 name").fill("calibration");
  await page.getByLabel("Variable 1 value").fill(variable);
  await page.getByRole("button", { name: "Register device" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible();
  await expect(page.getByText("calibration", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Edit device" }).click();
  await page.getByLabel("Description").fill("Updated sensor description");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Updated sensor description")).toBeVisible();
  const detail = await apiCall(page, "GET", `${apiList}/${eui}`);
  expect(detail.status()).toBe(200);
  const body = await detail.text();
  expect(body.includes(variable)).toBe(false);
  expect(JSON.parse(body)).toMatchObject({
    variableNames: ["calibration"],
    tags: { location: tag },
  });
  await register(page, other, `${title} secondary`);
  await page.goto(list);
  await page.getByLabel("Search device names").fill(title);
  await page.getByRole("button", { name: "Apply filters" }).click();
  await page
    .getByRole("checkbox", { name: `Select ${title}`, exact: true })
    .check();
  await page
    .getByRole("checkbox", { name: `Select ${title} secondary` })
    .check();
  await page
    .getByRole("button", { name: "Disable selected", exact: true })
    .click();
  await confirm(page, "Disable selected devices");
  await expect(
    page.getByRole("status").filter({ hasText: "2 of 2 updated." }),
  ).toBeVisible();
  await page.getByLabel("Filter tag name").fill("location");
  await page.getByLabel("Filter tag value").fill(tag);
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    page.getByRole("link", { name: `${title} secondary`, exact: true }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: title, exact: true }).click();
  await page
    .getByRole("button", { name: "Delete device", exact: true })
    .click();
  await confirm(page, "Delete device", eui);
  await expect(page).toHaveURL(new RegExp(`${list}$`));
  expect(
    (await apiCall(page, "DELETE", `${apiList}/${other}`, ack)).status(),
  ).toBe(204);
});

test("@both OTAA keys require explicit reveal and never appear in ordinary responses or storage", async ({
  page,
}) => {
  const eui = deviceId();
  const root = secret();
  const replacement = secret();
  const bodies = recordApiBodies(page);
  await signIn(page, fixture.users.scopedWriter);
  await register(page, eui, `M7 OTAA ${unique()}`);
  await page.goto(`${list}/${eui}`);
  await page.getByRole("tab", { name: "OTAA keys" }).click();
  await page.getByRole("button", { name: "Configure OTAA keys" }).click();
  await page.getByLabel("Application root key (AppKey)").fill(root);
  await page.getByRole("button", { name: "Review keys" }).click();
  await confirm(page, "Save keys");
  await expect(page.getByText("Root keys configured.")).toBeVisible();
  expect(bodies.some((body) => body.includes(root))).toBe(false);
  await page.getByRole("button", { name: "Reveal OTAA keys" }).click();
  await confirm(page, "Reveal OTAA keys");
  const modal = page.getByRole("dialog", { name: "OTAA device keys" });
  await expect(modal).toBeVisible();
  expect(
    (await modal.getByLabel("Application root key (AppKey)").inputValue()) ===
      root,
  ).toBe(true);
  await modal.getByRole("button", { name: "Close", exact: true }).click();
  await expect(modal).toHaveCount(0);
  await page.getByRole("button", { name: "Edit OTAA keys" }).click();
  await page.getByLabel("Application root key (AppKey)").fill(replacement);
  await page.getByRole("button", { name: "Review key changes" }).click();
  await confirm(page, "Replace keys");
  await expect(
    page.getByRole("button", { name: "Edit OTAA keys" }),
  ).toBeVisible();
  const noStore = await apiCall(page, "GET", `${apiList}/${eui}/keys`);
  expect(noStore.headers()["cache-control"]).toBe("no-store");
  expect(await noStore.json()).toEqual({ configured: true });
  expect(bodies.some((body) => body.includes(replacement))).toBe(false);
  const storage = await page.evaluate(() =>
    JSON.stringify({ localStorage, sessionStorage, cookie: document.cookie }),
  );
  expect(storage.includes(root) || storage.includes(replacement)).toBe(false);
  await page.getByRole("button", { name: "Reset device nonces" }).click();
  const reset = page.waitForResponse((response) =>
    response.url().endsWith("/reset-nonces"),
  );
  await confirm(page, "Reset device nonces", eui);
  expect((await reset).status()).toBe(204);
  await page.getByRole("button", { name: "Delete OTAA keys" }).click();
  await confirm(page, "Delete OTAA keys", eui);
  await expect(page.getByText("No root keys configured.")).toBeVisible();
  expect(
    (await apiCall(page, "DELETE", `${apiList}/${eui}`, ack)).status(),
  ).toBe(204);
});

test("@both activated disabled ABP device queues data and flushes without a radio", async ({
  page,
}) => {
  const eui = deviceId();
  const appKey = secret();
  const network = secret();
  await signIn(page, fixture.users.scopedWriter);
  await register(page, eui, `M7 ABP ${unique()}`, fixture.abpProfile.id);
  await page.goto(`${list}/${eui}`);
  await page.getByRole("tab", { name: "Activation" }).click();
  await page.getByRole("button", { name: "Configure ABP session" }).click();
  await page.getByRole("button", { name: "Generate DevAddr" }).click();
  await expect(page.getByLabel("DevAddr")).toHaveValue(/^[a-f0-9]{8}$/);
  await page.getByLabel("Application session key (AppSKey)").fill(appKey);
  await page.getByLabel("Network session key (NwkSKey)").fill(network);
  await page.getByRole("button", { name: "Review activation" }).click();
  await confirm(page, "Activate ABP session");
  await expect(
    page.getByRole("button", { name: "Deactivate device" }),
  ).toBeVisible();
  const activation = await apiCall(page, "GET", `${apiList}/${eui}/activation`);
  const metadata = await activation.text();
  expect(metadata.includes(appKey) || metadata.includes(network)).toBe(false);
  await page.getByRole("button", { name: "Reveal session keys" }).click();
  await confirm(page, "Reveal session keys");
  const modal = page.getByRole("dialog", { name: "Device session keys" });
  expect(
    (await modal
      .getByLabel("Application session key (AppSKey)")
      .inputValue()) === appKey,
  ).toBe(true);
  await modal.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("tab", { name: "Downlink queue" }).click();
  await page.getByRole("button", { name: "New downlink" }).click();
  await page.getByLabel("FPort").fill("10");
  await page.getByLabel("Payload", { exact: true }).fill("0102");
  await page.getByRole("button", { name: "Review downlink" }).click();
  await confirm(page, "Enqueue downlink");
  await expect(
    page.getByRole("status").filter({ hasText: "Downlink queued." }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Queued", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "AQI=", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove item", exact: true }).click();
  await confirm(page, "Remove queued item");
  await expect(page.getByText("The downlink queue is empty.")).toBeVisible();
  await page.getByRole("button", { name: "New downlink" }).click();
  await page.getByRole("button", { name: "Check next frame counter" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "current estimate" }),
  ).toBeVisible();
  await page.getByLabel("Payload", { exact: true }).fill("0304");
  await page.getByRole("button", { name: "Review downlink" }).click();
  await confirm(page, "Enqueue downlink");
  await expect(
    page.getByRole("cell", { name: "AwQ=", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Flush queue", exact: true }).click();
  await confirm(page, "Flush queue", eui);
  await expect(page.getByText("The downlink queue is empty.")).toBeVisible();
  // Simulate an ambiguous BFF response without dispatching a second real write.
  let attempts = 0;
  await page.route(`**${apiList}/${eui}/queue`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    attempts += 1;
    await route.fulfill({
      status: 504,
      json: {
        error: {
          code: "UPSTREAM_TIMEOUT",
          message: "Timed out.",
          requestId: "fixture",
        },
      },
    });
  });
  await page.getByRole("button", { name: "New downlink" }).click();
  await page.getByLabel("Payload", { exact: true }).fill("0506");
  await page.getByRole("button", { name: "Review downlink" }).click();
  await confirm(page, "Enqueue downlink");
  await expect(page.getByText("The outcome is unknown.")).toBeVisible();
  expect(attempts).toBe(1);
  await page.getByRole("tab", { name: "Activation" }).click();
  await page.getByRole("button", { name: "Deactivate device" }).click();
  await confirm(page, "Deactivate device", eui);
  await expect(page.getByText("There is no active session.")).toBeVisible();
  expect(
    (await apiCall(page, "DELETE", `${apiList}/${eui}`, ack)).status(),
  ).toBe(204);
});

test("scoped and global requests reject a manually substituted DevEUI in another scope", async ({
  page,
  browser,
  baseURL,
}) => {
  const eui = deviceId();
  if (!baseURL) throw new Error("The loopback ByteCraft origin is required.");
  const context = await browser.newContext({ baseURL });
  const reader = await context.newPage();
  const globalContext = await browser.newContext({ baseURL });
  const global = await globalContext.newPage();
  const foreign = fixture.foreignDevice;
  const wrong = `${apiList}/${foreign.devEui}`;
  const correct = `/api/v1/tenants/${fixture.tenantB.id}/applications/${foreign.applicationId}/devices/${foreign.devEui}`;
  try {
    await Promise.all([
      signIn(page, fixture.users.scopedWriter),
      signIn(reader, fixture.users.scoped),
      signIn(global, operator),
    ]);
    await register(page, eui, `M7 scoped ${unique()}`);
    const target = `${apiList}/${eui}`;
    const results = await Promise.all([
      apiCall(reader, "GET", target),
      apiCall(reader, "PATCH", target, { name: "Forbidden" }),
      apiCall(reader, "POST", `${target}/queue`, {
        ...ack,
        fPort: 1,
        confirmed: false,
        expiresAt: null,
        encryptedFrameCounter: null,
        payload: { format: "hex", value: "0102" },
      }),
      apiCall(page, "GET", correct),
      apiCall(page, "GET", wrong),
      apiCall(page, "POST", `${wrong}/keys/reveal`, ack),
      apiCall(page, "POST", `${wrong}/activation/reveal`, ack),
      apiCall(page, "DELETE", `${wrong}/queue`, ack),
      apiCall(global, "GET", wrong),
      apiCall(global, "GET", correct),
    ]);
    expect(results.map((response) => response.status())).toEqual([
      200, 403, 403, 403, 403, 403, 403, 403, 404, 200,
    ]);
    await reader.goto(`${list}/${eui}`);
    await expect(reader.getByRole("tab", { name: "Activation" })).toBeVisible();
    await expect(reader.getByRole("link", { name: "Edit device" })).toHaveCount(
      0,
    );
    await reader.getByRole("tab", { name: "Downlink queue" }).click();
    await expect(
      reader.getByRole("button", { name: "New downlink" }),
    ).toHaveCount(0);
    await reader.goto(`${list}/${foreign.devEui}`);
    await expect(
      reader.getByText(/permission|access denied/i).first(),
    ).toBeVisible();
    expect(
      (
        await apiCall(global, "PATCH", target, {
          ...ack,
          deviceProfileId: foreign.profileId,
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await apiCall(global, "PATCH", target, {
          ...ack,
          applicationId: foreign.applicationId,
        })
      ).status(),
    ).toBe(404);

    const applications = `/api/v1/tenants/${fixture.tenantA.id}/applications`;
    const created = await apiCall(global, "POST", applications, {
      name: `M7 destination ${unique()}`,
      description: "",
      tags: {},
    });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const moved = `${applications}/${id}/devices/${eui}`;
    expect(
      (
        await apiCall(global, "PATCH", target, { ...ack, applicationId: id })
      ).status(),
    ).toBe(204);
    expect((await apiCall(global, "GET", moved)).status()).toBe(200);
    expect((await apiCall(global, "GET", target)).status()).toBe(404);
    expect((await apiCall(page, "GET", moved)).status()).toBe(403);
    expect((await apiCall(global, "DELETE", moved, ack)).status()).toBe(204);
    expect(
      (await apiCall(global, "DELETE", `${applications}/${id}`)).status(),
    ).toBe(204);
  } finally {
    await Promise.all([context.close(), globalContext.close()]);
  }
});
