// M9 multicast, relay, relay-gateway and FUOTA pages against the real lab.
// Enqueue, flush and FUOTA start are owner approved for this disposable lab
// only (2026-12-11): its gateways never poll the bridge, so nothing is sent.
import { appendFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  apiCall,
  fixture,
  recordApiBodies,
  signIn,
  unique,
} from "./fixture.js";

const tenant = `/tenants/${fixture.tenantA.id}`;
const app = `${tenant}/applications/${fixture.scopedApplication.id}`;
const api = `/api/v1${app}`;
const ack = { confirm: true };
const hex = (bytes: number) => randomBytes(bytes).toString("hex");

/** Registers a value the stack's log scan must never find. */
function secret(bytes = 16) {
  const value = hex(bytes);
  appendFileSync(
    `${process.env.BYTECRAFT_M1_LAB_DIR}/device-secrets`,
    `${value}\n`,
    { mode: 0o600 },
  );
  return value;
}

async function confirm(page: Page, label: string, typed?: string) {
  const dialog = page.getByRole("alertdialog");
  if (typed) await dialog.getByRole("textbox").fill(typed);
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

async function device(page: Page) {
  const devEui = hex(8);
  const created = await apiCall(page, "POST", `${api}/devices`, {
    name: `M9 member ${devEui}`,
    devEui,
    deviceProfileId: fixture.profile.id,
    isDisabled: true,
    skipFcntCheck: false,
    joinEui: "",
    description: "",
    tags: {},
    variables: {},
  });
  expect(created.status()).toBe(201);
  return devEui;
}

async function storage(page: Page) {
  return page.evaluate(() =>
    JSON.stringify({ localStorage, sessionStorage, cookie: document.cookie }),
  );
}

test("@both multicast keys stay hidden until a confirmed reveal; members are confirmed", async ({
  page,
}) => {
  const network = secret();
  const application = secret();
  const name = `M9 lights ${unique()}`;
  const bodies = recordApiBodies(page);
  await signIn(page, fixture.users.scopedWriter);
  const member = await device(page);
  await page.goto(app);
  await page.getByRole("link", { name: "Multicast groups" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Multicast groups" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "New multicast group" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Multicast address").fill(hex(4));
  await page
    .getByLabel("Multicast network session key (McNwkSKey)")
    .fill(network);
  await page
    .getByLabel("Multicast application session key (McAppSKey)")
    .fill(application);
  await page.getByRole("button", { name: "Create multicast group" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  expect(page.url()).toMatch(/multicast-groups\/[0-9a-f-]{36}$/);
  const html = await page.content();
  expect(html.includes(network) || html.includes(application)).toBe(false);
  expect(
    bodies.some((body) => body.includes(network) || body.includes(application)),
  ).toBe(false);

  await page.getByRole("button", { name: "Reveal session keys" }).click();
  await confirm(page, "Reveal session keys");
  const modal = page.getByRole("dialog", { name: "Multicast session keys" });
  await expect(modal).toBeVisible();
  expect(
    await modal
      .getByLabel("Multicast network session key (McNwkSKey)")
      .inputValue(),
  ).toBe(network);
  await modal.getByRole("button", { name: "Close", exact: true }).click();
  await expect(modal).toHaveCount(0);
  const kept = await storage(page);
  expect(kept.includes(network) || kept.includes(application)).toBe(false);

  await page.getByRole("tab", { name: "Devices" }).click();
  await page.getByLabel("DevEUI to add").fill(member);
  await page.getByRole("button", { name: "Review addition" }).click();
  await confirm(page, "Add device");
  const row = page.getByRole("row").filter({ hasText: member });
  await expect(row).toBeVisible();
  // A device from tenant B is refused without changing the group.
  const foreign = await apiCall(
    page,
    "POST",
    `${page.url().replace(/^https?:\/\/[^/]+/, "/api/v1")}/devices`,
    { ...ack, devEui: fixture.foreignDevice.devEui },
  );
  // Upstream refuses to read another tenant's device (403) before the BFF
  // compares applications (404); either way nothing is added.
  expect([403, 404]).toContain(foreign.status());
  // An application write link cannot change the queue upstream.
  await page.getByRole("tab", { name: "Queue" }).click();
  await expect(page.getByText("The multicast queue is empty.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Review multicast downlink" }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: "Devices" }).click();
  await row.getByRole("button", { name: "Remove" }).click();
  await confirm(page, "Remove device");
  await expect(row).toHaveCount(0);

  // The same membership from the device list's selection action.
  const groupPage = page.url();
  await page.goto(
    `${app}/devices?search=${encodeURIComponent(`M9 member ${member}`)}`,
  );
  await page
    .getByRole("checkbox", { name: `Select M9 member ${member}` })
    .check();
  await page.getByRole("button", { name: "Add to multicast group" }).click();
  const picker = page.getByRole("dialog", { name: "Add to multicast group" });
  await picker.getByLabel("Multicast group").selectOption({ label: name });
  await picker
    .getByRole("button", { name: "Add 1 device", exact: true })
    .click();
  await expect(page.getByText(`Added 1 device to ${name}.`)).toBeVisible();
  await page.goto(groupPage);
  await page.getByRole("tab", { name: "Devices" }).click();
  await expect(row).toBeVisible();

  await page.getByRole("button", { name: "Delete group" }).click();
  await confirm(page, "Delete multicast group", name);
  await expect(page).toHaveURL(new RegExp(`${app}/multicast-groups$`));
  await expect(page.getByRole("link", { name })).toHaveCount(0);
  await apiCall(page, "DELETE", `${api}/devices/${member}`, ack);
});

test("tenant administrators queue and flush multicast downlinks after confirmation", async ({
  page,
}) => {
  await signIn(page, fixture.users.tenantAdmin);
  const gatewayId = hex(8);
  const gateways = `/api/v1${tenant}/gateways`;
  expect(
    (
      await apiCall(page, "POST", gateways, {
        gatewayId,
        name: `M9 border ${unique()}`,
        description: "",
        location: null,
        tags: {},
        statsInterval: 30,
        downlinkPriority: 10,
      })
    ).status(),
  ).toBe(201);
  const name = `M9 queue ${unique()}`;
  const created = await apiCall(page, "POST", `${api}/multicast-groups`, {
    name,
    region: "EU868",
    mcAddr: hex(4),
    fCnt: 0,
    groupType: "CLASS_B",
    dr: 3,
    frequency: 869525000,
    // Every 128 s, so the queued item stays observable.
    classBPingSlotPeriodicity: 7,
    classCSchedulingType: "DELAY",
    mcNwkSKey: secret(),
    mcAppSKey: secret(),
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  await page.goto(`${app}/multicast-groups/${id}`);
  await page.getByRole("tab", { name: "Gateways" }).click();
  await page.getByLabel("Gateway ID to add").fill(gatewayId);
  await page.getByRole("button", { name: "Review addition" }).click();
  await confirm(page, "Add gateway");
  await expect(
    page.getByRole("row").filter({ hasText: gatewayId }),
  ).toBeVisible();

  await page.getByRole("tab", { name: "Queue" }).click();
  await page.getByLabel("FPort").fill("12");
  await page
    .getByRole("textbox", { name: "Payload", exact: true })
    .fill("0a0b0c");
  await page.getByRole("button", { name: "Review multicast downlink" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("cannot be recalled");
  await confirm(page, "Enqueue multicast downlink", name);
  await expect(
    page.getByText("Multicast downlink queued with frame counter 0."),
  ).toBeVisible();
  const queued = page
    .getByRole("region", { name: "Multicast queue" })
    .getByRole("row")
    .filter({ hasText: "CgsM" });
  await expect(queued).toBeVisible();
  await page.getByRole("button", { name: "Flush queue" }).click();
  await confirm(page, "Flush multicast queue", name);
  await expect(page.getByText("The multicast queue is empty.")).toBeVisible();

  expect(
    (
      await apiCall(page, "DELETE", `${api}/multicast-groups/${id}`, ack)
    ).status(),
  ).toBe(204);
  await apiCall(page, "DELETE", `${gateways}/${gatewayId}`);
});

test("@both FUOTA images upload once, read back as size and digest, and start after confirmation", async ({
  page,
}) => {
  const image = randomBytes(4096);
  const digest = createHash("sha256").update(image).digest("hex");
  const encoded = image.toString("base64");
  const name = `M9 firmware ${unique()}`;
  const bodies = recordApiBodies(page);
  await signIn(page, fixture.users.scopedWriter);
  const member = await device(page);
  await page.goto(app);
  await page.getByRole("link", { name: "Firmware updates" }).click();
  await page.getByRole("link", { name: "New deployment" }).click();
  await page.getByLabel("Name").fill(name);
  await page
    .getByRole("combobox", { name: "Device profile" })
    .selectOption(fixture.profile.id);
  await page.getByLabel("Firmware image").setInputFiles({
    name: "firmware.bin",
    mimeType: "application/octet-stream",
    buffer: image,
  });
  await expect(
    page.getByText("firmware.bin: 4.0 KiB ready to upload."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create deployment" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText(digest)).toBeVisible();
  // Only the create request carried the image; no response returns it.
  expect(bodies.some((body) => body.includes(encoded.slice(0, 64)))).toBe(
    false,
  );
  expect((await storage(page)).includes(encoded.slice(0, 64))).toBe(false);

  await page.getByRole("tab", { name: "Devices" }).click();
  await page
    .getByLabel("DevEUIs to add")
    .fill(`${member}, ${fixture.foreignDevice.devEui}`);
  await page.getByRole("button", { name: "Review addition" }).click();
  // ChirpStack refuses the whole batch: one device is not in this
  // application. The dialog stays open with the error.
  const batch = page.getByRole("alertdialog");
  await batch
    .getByRole("button", { name: "Add 2 devices", exact: true })
    .click();
  await expect(batch.getByRole("alert")).toBeVisible();
  await batch.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByText("No devices are in this deployment."),
  ).toBeVisible();
  await page.getByLabel("DevEUIs to add").fill(member);
  await page.getByRole("button", { name: "Review addition" }).click();
  await confirm(page, "Add 1 device");
  await expect(page.getByRole("row").filter({ hasText: member })).toBeVisible();

  await page.getByRole("button", { name: "Start deployment" }).click();
  await expect(page.getByRole("alertdialog")).toContainText(
    "changes device firmware",
  );
  await confirm(page, "Start deployment", name);
  await expect(
    page.getByRole("button", { name: "Start deployment" }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Edit deployment" })).toHaveCount(
    0,
  );
  await page.getByRole("tab", { name: "Jobs" }).click();
  await expect(page.getByText("Create multicast group")).toBeVisible();
  const again = await apiCall(
    page,
    "POST",
    `${page
      .url()
      .replace(/^https?:\/\/[^/]+/, "/api/v1")
      .replace("/fuota/", "/fuota-deployments/")}/start`,
    ack,
  );
  expect(again.status()).toBe(409);

  await page.getByRole("button", { name: "Delete deployment" }).click();
  await confirm(page, "Delete deployment", name);
  await expect(page).toHaveURL(new RegExp(`${app}/fuota$`));
  await apiCall(page, "DELETE", `${api}/devices/${member}`, ack);
});

test("read-only members see M9 pages without write controls", async ({
  page,
}) => {
  await signIn(page, fixture.users.tenantAdmin);
  const created = await apiCall(page, "POST", `${api}/multicast-groups`, {
    name: `M9 read ${unique()}`,
    region: "EU868",
    mcAddr: hex(4),
    fCnt: 0,
    groupType: "CLASS_C",
    dr: 0,
    frequency: 869525000,
    classBPingSlotPeriodicity: 0,
    classCSchedulingType: "DELAY",
    mcNwkSKey: secret(),
    mcAppSKey: secret(),
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`${tenant}/relay-gateways`);
  await expect(
    page.getByText(
      "No relay gateways have reported through this tenant’s border gateways.",
    ),
  ).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, fixture.users.scoped);
  await page.goto(`${app}/multicast-groups/${id}`);
  await expect(
    page.getByRole("button", { name: "Reveal session keys" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit group" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete group" })).toHaveCount(
    0,
  );
  await page.getByRole("tab", { name: "Devices" }).click();
  await expect(page.getByLabel("DevEUI to add")).toHaveCount(0);
  await page.goto(`${app}/relays`);
  await expect(
    page.getByText(
      "No device in this application uses a relay-enabled device profile.",
    ),
  ).toBeVisible();
  await page.goto(`${app}/fuota`);
  await expect(page.getByRole("link", { name: "New deployment" })).toHaveCount(
    0,
  );
  const refused = await apiCall(
    page,
    "DELETE",
    `${api}/multicast-groups/${id}`,
    ack,
  );
  expect(refused.status()).toBe(403);

  await page.context().clearCookies();
  await signIn(page, fixture.users.tenantAdmin);
  await apiCall(page, "DELETE", `${api}/multicast-groups/${id}`, ack);
});
