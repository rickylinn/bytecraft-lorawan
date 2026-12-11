// M8 browser checks against the real pinned stack: dashboards, search,
// regions, device metrics and live views. The live-view test sends one
// synthetic Semtech UDP packet to the lab gateway bridge on loopback, so the
// frames and events shown are ChirpStack's own. No physical gateway or radio.
import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { appendFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  pushData,
  unconfirmedUplink,
} from "../../packages/chirpstack-client/src/fixtures/uplink.js";
import {
  JWT_PATTERN,
  apiCall,
  fixture,
  knownSecrets,
  operator,
  recordApiBodies,
  signIn,
  unique,
} from "./fixture.js";

const tenantA = fixture.tenantA.id;
const app = `/tenants/${tenantA}/applications/${fixture.scopedApplication.id}`;
const apiDevices = `/api/v1${app}/devices`;
const ack = { confirm: true };
const hex = (bytes: number) => randomBytes(bytes).toString("hex");

/** Keys made here are added to the lab's secret scan list. */
function secret() {
  const value = hex(16);
  appendFileSync(
    `${process.env.BYTECRAFT_M1_LAB_DIR}/device-secrets`,
    `${value}\n`,
    {
      mode: 0o600,
    },
  );
  return value;
}

function send(packet: Buffer) {
  const target = process.env.BYTECRAFT_M1_LAB_UDP ?? "";
  const [host, port] = target.split(":");
  const socket = createSocket("udp4");
  return new Promise<void>((resolve, reject) =>
    socket.send(packet, Number(port), host, (error) => {
      socket.close();
      if (error) reject(error);
      else resolve();
    }),
  );
}

test("@both a global administrator lands on the network dashboard", async ({
  page,
}) => {
  await signIn(page, operator);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Network dashboard" }),
  ).toBeVisible();
  await expect(page.getByText("4.20.2", { exact: true })).toBeVisible();
  const summary = page.getByRole("region", { name: "Network summary" });
  await expect(summary.getByText(/^\d+devices$/)).toBeVisible();
  await expect(summary.getByText(/^\d+gateways$/)).toBeVisible();
  await page.getByRole("link", { name: "Regions" }).click();
  await page.getByRole("link", { name: "eu868", exact: true }).click();
  await expect(page.getByText("RX2 frequency")).toBeVisible();
  await expect(page.getByRole("cell", { name: "868.1 MHz" })).toBeVisible();
});

test("@both members see their tenant's counts but not the server dashboard", async ({
  page,
}) => {
  await signIn(page, fixture.users.regular);
  await expect(
    page.getByRole("link", { name: "Network dashboard" }),
  ).toHaveCount(0);
  const server = await page.request.get("/api/v1/dashboard/summary");
  expect(server.status()).toBe(403);
  expect((await page.request.get("/api/v1/metadata/version")).status()).toBe(
    403,
  );
  await page.goto("/dashboard");
  await expect(page.getByText("Access denied")).toBeVisible();
  await page.goto(`/tenants/${tenantA}`);
  const summary = page.getByRole("region", { name: "Network summary" });
  await expect(summary.getByText(/^\d+devices$/)).toBeVisible();
  await expect(
    summary.getByText(/including ones you may not be able to open/),
  ).toBeVisible();
  // Another tenant's summary is refused by ChirpStack.
  expect(
    (
      await page.request.get(
        `/api/v1/tenants/${fixture.tenantB.id}/dashboard/summary`,
      )
    ).status(),
  ).toBe(403);
});

test("@both search returns only resources the user may open", async ({
  page,
}) => {
  const name = fixture.scopedApplication.name;
  await signIn(page, fixture.users.regular);
  const search = page.getByRole("combobox", { name: "Global search" });
  await search.fill(name);
  await expect(page.getByText("No matches you can open.")).toBeVisible();
  const refused = await page.request.get(
    `/api/v1/search?${new URLSearchParams({ q: name })}`,
  );
  expect((await refused.json()).items).toEqual([]);

  await page.context().clearCookies();
  await signIn(page, fixture.users.scopedWriter);
  await search.fill(name);
  const option = page.getByRole("option", { name: new RegExp(name) }).first();
  await expect(option).toBeVisible();
  await search.press("ArrowDown");
  await search.press("ArrowUp");
  await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${app}$`));
  expect((await page.request.get("/api/v1/search?q=x&limit=21")).status()).toBe(
    400,
  );
});

test("live views and metrics show a real lab uplink without exposing keys", async ({
  page,
}) => {
  test.skip(
    !process.env.BYTECRAFT_M1_LAB_UDP,
    "Needs the bundled gateway bridge.",
  );
  const bodies = recordApiBodies(page);
  const devEui = hex(8);
  const gatewayId = hex(8);
  const devAddr = `01${hex(3)}`;
  const appSKey = secret();
  const nwkSKey = secret();
  await signIn(page, fixture.users.tenantAdmin);
  expect(
    (
      await apiCall(page, "POST", `/api/v1/tenants/${tenantA}/gateways`, {
        gatewayId,
        name: `M8 dock gateway ${unique()}`,
        description: "",
        location: null,
        tags: {},
        statsInterval: 30,
        downlinkPriority: 1,
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await apiCall(page, "POST", apiDevices, {
        devEui,
        name: `M8 reefer ${unique()}`,
        description: "",
        deviceProfileId: fixture.abpProfile.id,
        isDisabled: false,
        skipFcntCheck: true,
        joinEui: "",
        tags: {},
        variables: {},
        // Disabling frame-counter checks needs explicit confirmation (M7).
        ...ack,
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await apiCall(page, "POST", `${apiDevices}/${devEui}/activation`, {
        ...ack,
        devAddr,
        fCntUp: 0,
        nFCntDown: 0,
        aFCntDown: 0,
        appSKey,
        nwkSEncKey: nwkSKey,
        sNwkSIntKey: nwkSKey,
        fNwkSIntKey: nwkSKey,
      })
    ).status(),
  ).toBe(204);

  try {
    // Open the device's live events, then send one uplink through the bridge.
    await page.goto(`${app}/devices/${devEui}`);
    await page.getByRole("tab", { name: "Events" }).click();
    const events = page.getByRole("tabpanel");
    await expect(events.getByText("Live", { exact: true })).toBeVisible();
    await send(
      pushData(
        gatewayId,
        unconfirmedUplink({
          devAddr,
          fCnt: 0,
          fPort: 2,
          payload: Buffer.from([1, 2, 3]),
          appSKey,
          nwkSKey,
        }),
      ),
    );
    const up = events
      .getByRole("list", { name: "Device events" })
      .getByText("up", { exact: true });
    await expect(up).toBeVisible({ timeout: 20_000 });
    await up.click();
    await expect(events.getByText(/"fPort": 2/)).toBeVisible();

    await page.getByRole("tab", { name: "LoRaWAN frames" }).click();
    const frames = page.getByRole("list", { name: "LoRaWAN frames" });
    await expect(frames.getByText("UnconfirmedDataUp").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(frames.getByText(`DevAddr ${devAddr}`).first()).toBeVisible();

    // Stop closes the connection; Start opens it again and replays history.
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByText("Live", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: "Metrics" }).click();
    await expect(
      page.getByRole("img", { name: /^Received: [1-9]\d* uplinks in total/ }),
    ).toBeVisible({ timeout: 20_000 });

    await page.goto(`/tenants/${tenantA}/gateways/${gatewayId}`);
    await page.getByRole("tab", { name: "LoRaWAN frames" }).click();
    await expect(
      page
        .getByRole("list", { name: "LoRaWAN frames" })
        .getByText("UnconfirmedDataUp")
        .first(),
    ).toBeVisible({ timeout: 20_000 });

    // A user without access to this application cannot open its streams;
    // a path naming the wrong application is 404 before anything opens.
    const wrong = await page.request.get(
      `/api/v1/tenants/${tenantA}/applications/${fixture.foreignDevice.applicationId}/devices/${devEui}/events/stream`,
    );
    expect([403, 404]).toContain(wrong.status());
  } finally {
    await apiCall(page, "DELETE", `${apiDevices}/${devEui}`, ack);
    await apiCall(
      page,
      "DELETE",
      `/api/v1/tenants/${tenantA}/gateways/${gatewayId}`,
    );
  }
  const seen = bodies.join("\n");
  for (const value of [appSKey, nwkSKey, ...knownSecrets]) {
    expect(seen.includes(value)).toBe(false);
  }
  expect(seen).not.toMatch(JWT_PATTERN);
});

test("@both other users cannot open a tenant's live views", async ({
  page,
}) => {
  await signIn(page, fixture.users.other);
  const device = await page.request.get(
    `${apiDevices}/${fixture.foreignDevice.devEui}/events/stream`,
  );
  expect([403, 404]).toContain(device.status());
  expect(device.headers()["content-type"]).toContain("application/json");
});
