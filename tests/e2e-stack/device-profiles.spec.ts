// M5 device profiles against the real ChirpStack stack. Write flows run on
// the bundled deployment; @both permission checks also run on standalone.
// Every profile created here is deleted again, and the seeded tenant A
// profile is restored after the scoped edit. The global library is the
// fictional fixture catalog test-stack.sh imports with ChirpStack's CLI.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  apiCall,
  fixture,
  knownSecrets,
  operator,
  recordApiBodies,
  signIn,
  unique,
} from "./fixture.ts";

const { tenantA, tenantB, users, profile: seeded } = fixture;
const base = `/tenants/${tenantA.id}/device-profiles`;
const api = `/api/v1/tenants/${tenantA.id}/device-profiles`;
const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const tab = (page: Page, name: string) =>
  page.getByRole("tab", { name: new RegExp(`^${name}`) });

type Detail = Record<string, unknown> & {
  id: string;
  tenantId: string | null;
  payloadCodecScript: string;
};

async function detail(page: Page, path: string) {
  const response = await apiCall(page, "GET", path);
  expect(response.status()).toBe(200);
  return (await response.json()) as Detail;
}

test("a device administrator creates, edits and deletes a profile with conditional fields", async ({
  page,
}) => {
  const name = `e2e-dp-${fixture.tag}-${unique()}`;
  const bodies = recordApiBodies(page);
  await signIn(page, users.deviceAdmin);
  await nav(page).getByRole("link", { name: "Device profiles" }).click();
  await expect(page).toHaveURL(base);
  await expect(
    page.getByRole("link", { name: seeded.name, exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Add device profile" }).click();

  // Region, LoRaWAN version and revision are never guessed.
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await tab(page, "Join").click();
  await page.getByRole("button", { name: "Add device profile" }).click();
  await expect(page.getByText("Some fields need attention")).toBeVisible();
  await expect(tab(page, "General")).toHaveAttribute("data-state", "active");
  await expect(page.getByText("Select a region.")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Region", exact: true })
    .selectOption("EU868");
  await page
    .getByLabel("LoRaWAN MAC version")
    .selectOption({ label: "LoRaWAN 1.0.3" });
  await page
    .getByLabel("Regional parameters revision")
    .selectOption({ label: "RP002-1.0.3" });
  // Only data rates the region's channels use are offered.
  await expect(page.getByLabel("DR5")).toBeVisible();
  await page.getByLabel("DR5").check();

  // ABP receive windows appear only without OTAA; defaults come from
  // ChirpStack's region, on request.
  await tab(page, "Join").click();
  await expect(page.getByLabel("RX2 frequency (Hz)")).toHaveCount(0);
  await page
    .getByRole("switch", { name: "Over-the-air activation (OTAA)" })
    .click();
  const rx2 = page.getByLabel("RX2 frequency (Hz)");
  await expect(rx2).toHaveValue("0");
  await page.getByRole("button", { name: "Use region defaults" }).click();
  await expect(rx2).not.toHaveValue("0");

  await tab(page, "Class B / C").click();
  await expect(page.getByLabel("Ping-slot periodicity")).toHaveCount(0);
  await page.getByRole("switch", { name: "Supports Class B" }).click();
  await page
    .getByLabel("Ping-slot periodicity")
    .selectOption({ label: "Every 8 seconds" });

  // Relay fields follow ChirpStack's relay and relay-end-device conditions.
  await tab(page, "Relay").click();
  for (const label of ["Relay enabled", "Use the relay only"]) {
    await expect(page.getByRole("switch", { name: label })).toHaveCount(0);
  }
  await expect(page.getByLabel("Activation mode")).toHaveCount(0);
  const relayEd = page.getByRole("switch", {
    name: "Relay-capable end device",
  });
  await relayEd.click();
  await expect(
    page.getByRole("switch", { name: "Use the relay only" }),
  ).toBeVisible();
  await expect(page.getByLabel("Activation mode")).toBeVisible();
  await expect(page.getByLabel("CAD periodicity")).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Relay enabled" })).toHaveCount(
    0,
  );
  await relayEd.click();
  await expect(page.getByLabel("Activation mode")).toHaveCount(0);

  // The codec is text only: a script that would mark the page if it ran.
  await tab(page, "Codec").click();
  await page
    .getByRole("combobox", { name: "Codec", exact: true })
    .selectOption("JS");
  await expect(page.getByText("Runs in ChirpStack only")).toBeVisible();
  const script = `globalThis.__bytecraftCodecRan = true;\nfunction decodeUplink(input) { return { data: { n: input.bytes.length } }; }\n`;
  await page.getByLabel("Codec functions (JavaScript)").fill(script);

  await tab(page, "Measurements").click();
  await page.getByRole("button", { name: "Add measurement" }).click();
  await page.getByRole("button", { name: "Add measurement" }).click();
  await page.getByLabel("Measurement 1 key").fill("temperature");
  await page.getByLabel("Measurement 2 key").fill("temperature");
  await page.getByRole("button", { name: "Add device profile" }).click();
  await expect(
    page.getByText("Measurement keys must be unique."),
  ).toBeVisible();
  await page.getByLabel("Measurement 2 key").fill("humidity");
  await page.getByLabel("Measurement 2 kind").selectOption("GAUGE");

  await tab(page, "Tags").click();
  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByLabel("Tag 1 key").fill("site");
  await page.getByLabel("Tag 1 value").fill("dock-4");

  await page.getByRole("button", { name: "Add device profile" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/[0-9a-f-]{36}$`));
  const id = page.url().split("/").pop()!;
  try {
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    const created = await detail(page, `${api}/${id}`);
    expect(created).toMatchObject({
      tenantId: tenantA.id,
      region: "EU868",
      macVersion: "LORAWAN_1_0_3",
      regParamsRevision: "RP002_1_0_3",
      supportsOtaa: false,
      supportsClassB: true,
      classBPingSlotPeriodicity: 3,
      payloadCodecRuntime: "JS",
      payloadCodecScript: script,
      supportedUplinkDataRates: [5],
      measurements: {
        temperature: { name: "", kind: "GAUGE" },
        humidity: { name: "", kind: "GAUGE" },
      },
      tags: { site: "dock-4" },
    });
    expect(created.abpRx2Freq).toBeGreaterThan(0);
    expect(
      await page.evaluate(
        () => (globalThis as Record<string, unknown>).__bytecraftCodecRan,
      ),
    ).toBeUndefined();

    // An edit sends only the changed field; nothing else is reset.
    await page.reload();
    await page
      .getByRole("textbox", { name: "Name", exact: true })
      .fill(`${name}-renamed`);
    const patch = page.waitForRequest(
      (request) =>
        request.method() === "PATCH" && request.url().endsWith(`${api}/${id}`),
    );
    await page.getByRole("button", { name: "Save changes" }).click();
    expect((await patch).postDataJSON()).toEqual({ name: `${name}-renamed` });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      `${name}-renamed`,
    );
    const updated = await detail(page, `${api}/${id}`);
    expect(updated).toEqual({
      ...created,
      name: `${name}-renamed`,
      updatedAt: updated.updatedAt,
    });

    // Deleting names the device cascade and needs the name typed.
    await page.getByRole("button", { name: "Delete" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("every device that uses it");
    await expect(dialog).toContainText(
      "ByteCraft cannot show how many devices will be deleted",
    );
    await dialog.getByRole("textbox").fill(`${name}-renamed`);
    await dialog
      .getByRole("button", { name: "Delete profile and its devices" })
      .click();
    await expect(page).toHaveURL(base);
    expect((await apiCall(page, "GET", `${api}/${id}`)).status()).toBe(403);
  } finally {
    // Cleanup if an assertion failed before the delete.
    await apiCall(page, "DELETE", `${api}/${id}`);
  }
  for (const body of bodies) {
    for (const secret of knownSecrets) expect(body).not.toContain(secret);
  }
});

test("a tenant administrator copies a library profile from the vendor catalog", async ({
  page,
}) => {
  await signIn(page, users.tenantAdmin);
  await page.goto(base);
  await page.getByRole("link", { name: "Copy from library" }).click();
  await page.getByRole("link", { name: "Browse vendors" }).click();
  await page.getByRole("link", { name: "ByteCraft Fixture Devices" }).click();
  await expect(page.getByText("65001")).toBeVisible();
  // Catalog deletes are for global administrators only.
  await expect(page.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Fixture Climate Sensor" }).click();
  const rows = page
    .getByRole("row")
    .filter({ hasText: "Fixture Climate Sensor" });
  await expect(rows).toHaveCount(2);
  const eu = rows.filter({ hasText: "EU868" });
  await eu.getByRole("button", { name: /Copy to tenant/ }).click();
  const dialog = page.getByRole("dialog");
  const copyName = `e2e-copy-${fixture.tag}-${unique()}`;
  await dialog.getByLabel("Name").fill(copyName);
  await dialog.getByRole("button", { name: "Copy profile" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/[0-9a-f-]{36}$`));
  const id = page.url().split("/").pop()!;
  try {
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(copyName);
    // An independent tenant profile: editable, not linked to the catalog.
    await expect(page.getByText("From the vendor device catalog")).toHaveCount(
      0,
    );
    const copy = await detail(page, `${api}/${id}`);
    expect(copy).toMatchObject({
      tenantId: tenantA.id,
      region: "EU868",
      payloadCodecRuntime: "JS",
      deviceId: null,
    });
    expect(copy.payloadCodecScript).toContain("function decodeUplink");
  } finally {
    expect((await apiCall(page, "DELETE", `${api}/${id}`)).status()).toBe(204);
  }
});

test("a regular member reads profiles and the library but cannot change them @both", async ({
  page,
}) => {
  await signIn(page, users.regular);
  await nav(page).getByRole("link", { name: "Device profiles" }).click();
  await expect(
    page.getByRole("link", { name: "Add device profile" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Copy from library" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: seeded.name, exact: true }).click();
  await expect(page.getByText("View only")).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Name", exact: true }),
  ).toBeDisabled();
  // Tabs stay usable for reading.
  await tab(page, "Codec").click();
  await expect(
    page.getByRole("combobox", { name: "Codec", exact: true }),
  ).toBeDisabled();
  for (const label of ["Save changes", "Delete"]) {
    await expect(page.getByRole("button", { name: label })).toHaveCount(0);
  }
  await page.goto(`${base}/new`);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();

  // ChirpStack itself refuses the writes, whatever the UI shows.
  const stored = await detail(page, `${api}/${seeded.id}`);
  const fields: Record<string, unknown> = { ...stored };
  for (const key of [
    "id",
    "tenantId",
    "deviceId",
    "firmwareVersion",
    "createdAt",
    "updatedAt",
  ]) {
    delete fields[key];
  }
  expect(
    (await apiCall(page, "POST", api, { ...fields, name: "x" })).status(),
  ).toBe(403);
  expect(
    (
      await apiCall(page, "PATCH", `${api}/${seeded.id}`, { name: "x" })
    ).status(),
  ).toBe(403);
  expect((await apiCall(page, "DELETE", `${api}/${seeded.id}`)).status()).toBe(
    403,
  );

  // The library is readable by every user, read-only for members.
  await page.goto(base);
  await page
    .getByRole("link", { name: "Profile library", exact: true })
    .click();
  await expect(
    page.getByRole("cell", { name: /Fixture Climate Sensor/ }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Copy to tenant/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Add library profile" }),
  ).toHaveCount(0);
});

test("a device-profile link allows editing only the linked profile @both", async ({
  page,
}) => {
  await signIn(page, users.profileAdmin);
  await page.goto(`${base}/${seeded.id}`);
  await expect(
    page.getByText("You can edit this profile through a device-profile link"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  const before = await detail(page, `${api}/${seeded.id}`);
  const description = `scoped edit ${unique()}`;
  try {
    await page.getByLabel("Description").fill(description);
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().endsWith(`${api}/${seeded.id}`),
    );
    await page.getByRole("button", { name: "Save changes" }).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByLabel("Description")).toHaveValue(description);
    expect((await detail(page, `${api}/${seeded.id}`)).description).toBe(
      description,
    );
  } finally {
    await apiCall(page, "PATCH", `${api}/${seeded.id}`, {
      description: before.description as string,
    });
  }
  // The link covers this profile only, and never deletion or creation.
  const list = (await (
    await apiCall(page, "GET", `${api}?search=other-${fixture.tag}`)
  ).json()) as { items: { id: string }[] };
  const other = list.items[0]!.id;
  await page.goto(`${base}/${other}`);
  await expect(page.getByText("View only")).toBeVisible();
  expect(
    (await apiCall(page, "PATCH", `${api}/${other}`, { name: "x" })).status(),
  ).toBe(403);
  expect((await apiCall(page, "DELETE", `${api}/${seeded.id}`)).status()).toBe(
    403,
  );
  await page.goto(`${base}/new`);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
});

test("profiles never cross tenants @both", async ({ page }) => {
  // A member of tenant B cannot list or read tenant A's profiles.
  await signIn(page, users.other);
  expect((await apiCall(page, "GET", api)).status()).toBe(403);
  expect((await apiCall(page, "GET", `${api}/${seeded.id}`)).status()).toBe(
    403,
  );
  await page.goto(base);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
  await page.context().clearCookies();

  // A global administrator can read every profile, but not through the
  // wrong tenant's URL, and a tenant profile is not a library profile.
  await signIn(page, operator);
  const foreign = `/api/v1/tenants/${tenantB.id}/device-profiles/${seeded.id}`;
  expect((await apiCall(page, "GET", foreign)).status()).toBe(404);
  expect(
    (
      await apiCall(page, "PATCH", foreign, { description: "cross-tenant" })
    ).status(),
  ).toBe(404);
  expect(
    (
      await apiCall(page, "GET", `/api/v1/global-device-profiles/${seeded.id}`)
    ).status(),
  ).toBe(404);
  expect((await detail(page, `${api}/${seeded.id}`)).description).not.toBe(
    "cross-tenant",
  );
  await page.goto(`/tenants/${tenantB.id}/device-profiles/${seeded.id}`);
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
});
