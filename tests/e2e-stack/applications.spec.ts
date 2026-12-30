import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createChirpStackClient } from "../../packages/chirpstack-client/dist/index.js";
import {
  apiCall,
  fixture,
  JWT_PATTERN,
  operator,
  recordApiBodies,
  signIn,
  unique,
} from "./fixture.js";

function registerSecretMarkers(markers: string[]) {
  appendFileSync(
    `${process.env.BYTECRAFT_M1_LAB_DIR}/integration-secrets`,
    markers.join("\n") + "\n",
    { mode: 0o600 },
  );
}

const list = `/tenants/${fixture.tenantA.id}/applications`;
const apiList = `/api/v1${list}`;
const scoped = `${list}/${fixture.scopedApplication.id}`;
const name = () => `M6 application ${unique()}`;

async function createApplication(page: Page, title: string) {
  const response = await apiCall(page, "POST", apiList, {
    name: title,
    description: "",
    tags: {},
  });
  expect(response.status()).toBe(201);
  const { id } = (await response.json()) as { id: string };
  return id;
}

test("@both application CRUD, HTTP credential lifecycle and duplicate handling", async ({
  page,
}) => {
  const title = name();
  const initial = randomBytes(18).toString("hex");
  const replacement = randomBytes(18).toString("hex");
  const urlSecret = randomBytes(18).toString("hex");
  registerSecretMarkers([initial, replacement, urlSecret]);
  const bodies = recordApiBodies(page);
  await signIn(page, fixture.users.tenantAdmin);
  await page.goto(list);
  await page.getByRole("link", { name: "Add application" }).click();
  await page.getByLabel("Name", { exact: false }).fill(title);
  await page.getByLabel("Description").fill("Receiving dock");
  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByLabel("Tag 1 key").fill("site");
  await page.getByLabel("Tag 1 value").fill("dock-4");
  await page.getByRole("button", { name: "Add application" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").at(-1)!;
  const path = `${apiList}/${id}/integrations/http`;
  const endpoint = process.env.BYTECRAFT_M1_LAB_GRPC;
  if (!endpoint?.startsWith("127.0.0.1:"))
    throw new Error("The loopback fixture is required.");
  const client = createChirpStackClient({
    endpoint,
    security: { tls: false },
    timeoutMs: 5000,
  });
  const upstream = await client.login(operator);
  try {
    await expect(page.getByText("dock-4")).toBeVisible();
    await page.getByRole("link", { name: "Edit application" }).click();
    await page.getByLabel("Description").fill("Updated receiving dock");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Updated receiving dock")).toBeVisible();
    await expect(page.getByText("dock-4")).toBeVisible();
    await page.getByRole("link", { name: "Integrations", exact: true }).click();
    await page
      .getByRole("link", { name: "Configure HTTP", exact: true })
      .click();
    await page
      .getByLabel("Event endpoint URLs")
      .fill(
        `https://hooks.example.invalid/events?key=${urlSecret}, https://backup.example.invalid/events`,
      );
    await page.getByRole("button", { name: "Add header" }).click();
    await page.getByLabel("Header 1 name").fill("Authorization");
    await page.getByLabel("Header 1 value").fill(initial);
    await page.getByRole("button", { name: "Configure integration" }).click();
    await expect(
      page.getByRole("link", { name: "Edit HTTP", exact: true }),
    ).toBeVisible();
    expect(
      (await upstream.getIntegration("http", id))?.headers.Authorization ===
        initial,
    ).toBe(true);

    const duplicate = await apiCall(page, "POST", path, {
      config: {
        encoding: "JSON",
        eventEndpointUrl: "https://hooks.example.invalid/events",
      },
      secrets: { headers: {} },
    });
    expect(duplicate.status()).toBe(409);
    expect((await duplicate.json()).error.code).toBe("CONFLICT");
    await page.getByRole("link", { name: "Edit HTTP", exact: true }).click();
    await expect(page.getByText("Authorization · Configured")).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await page.getByLabel("Payload encoding").selectOption("PROTOBUF");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByRole("link", { name: "Edit HTTP", exact: true }),
    ).toBeVisible();
    expect(
      (await upstream.getIntegration("http", id))?.headers.Authorization ===
        initial,
    ).toBe(true);

    await page.getByRole("link", { name: "Edit HTTP", exact: true }).click();
    await page
      .getByRole("button", { name: "Replace Authorization value" })
      .click();
    expect((await page.getByLabel("Header 1 value").inputValue()) === "").toBe(
      true,
    );
    await page.getByLabel("Header 1 value").fill(replacement);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByRole("link", { name: "Edit HTTP", exact: true }),
    ).toBeVisible();
    expect(
      (await upstream.getIntegration("http", id))?.headers.Authorization ===
        replacement,
    ).toBe(true);
    await page.getByRole("link", { name: "Edit HTTP", exact: true }).click();
    await page.getByRole("button", { name: "Remove Authorization" }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByRole("link", { name: "Edit HTTP", exact: true }),
    ).toBeVisible();
    const stored = await upstream.getIntegration("http", id);
    expect(stored?.headers).toEqual({});
    expect(stored?.eventEndpointUrl.includes(urlSecret)).toBe(true);
    expect(
      bodies.every(
        (body) =>
          !body.includes(initial) &&
          !body.includes(replacement) &&
          !body.includes(urlSecret) &&
          !JWT_PATTERN.test(body),
      ),
    ).toBe(true);
    const storage = await page.evaluate(() =>
      JSON.stringify({
        local: { ...localStorage },
        session: { ...sessionStorage },
      }),
    );
    expect(
      !storage.includes(initial) &&
        !storage.includes(replacement) &&
        !JWT_PATTERN.test(storage),
    ).toBe(true);

    await page.goto(list);
    await page
      .getByRole("searchbox", { name: "Search applications" })
      .fill(title);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("button", { name: "Delete application" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(
      dialog.getByText(/number of affected records is unknown/),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Delete application" }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.getByRole("button", { name: "Delete application" }).click();
    await dialog.getByRole("textbox").fill(title);
    await dialog.getByRole("button", { name: "Delete application" }).click();
    await expect(
      page.getByRole("heading", { name: "Applications" }),
    ).toBeVisible();
    expect((await apiCall(page, "GET", `${apiList}/${id}`)).ok()).toBe(false);
  } finally {
    client.close();
  }
});

const forms: Record<string, Record<string, string>> = {
  InfluxDB: {
    "Endpoint URL": "https://influx.example.invalid",
    "Database name": "lab",
  },
  ThingsBoard: { "Server URL": "https://things.example.invalid" },
  myDevices: { "Endpoint URL": "https://devices.example.invalid" },
  "Google Cloud Pub/Sub": {
    "Project ID": "lab-project",
    "Topic name": "events",
    "Service account JSON": '{"fixture":true}',
  },
  "AWS SNS": {
    "AWS region": "us-east-1",
    "Topic ARN": "arn:aws:sns:us-east-1:123456789012:lab",
    "Access key ID": "fixture-id",
    "Secret access key": "fixture-key",
  },
  "Azure Service Bus": {
    "Topic or queue name": "events",
    "Connection string":
      "Endpoint=sb://lab.example.invalid/;SharedAccessKeyName=fixture;SharedAccessKey=fixture-only",
  },
  "Pilot Things": {
    "Server URL": "https://pilot.example.invalid",
    "Authentication token": "fixture-token",
  },
  IFTTT: {
    "Event prefix": "Lab",
    "Uplink payload key 1": "temperature",
    "Webhook key": "fixture-key",
  },
  Blynk: { "API token": "fixture-token" },
};

test("all remaining integration forms, MQTT certificate and responsive dark theme", async ({
  page,
}) => {
  await signIn(page, fixture.users.tenantAdmin);
  const id = await createApplication(page, name());
  try {
    await page.goto(`${list}/${id}/integrations`);
    for (const [kind, fields] of Object.entries(forms)) {
      await page
        .getByRole("link", { name: `Configure ${kind}`, exact: true })
        .click();
      for (const [label, value] of Object.entries(fields))
        await page.getByLabel(label, { exact: true }).fill(value);
      await page.getByRole("button", { name: "Configure integration" }).click();
      await expect(
        page.getByRole("link", { name: `Edit ${kind}`, exact: true }),
      ).toBeVisible();
    }
    await page.getByRole("link", { name: "Edit Blynk", exact: true }).click();
    await expect(page.getByText("API token: Configured")).toBeVisible();
    await page.getByRole("button", { name: "Remove integration" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Remove integration" })
      .click();
    await expect(
      page.getByRole("link", { name: "Configure Blynk" }),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 800 });
    await page.getByRole("button", { name: "Application settings" }).click();
    await page.getByRole("button", { name: "Dark" }).click();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(
      page.getByRole("heading", { name: "Integrations", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);

    await page.getByRole("button", { name: "MQTT client certificate" }).click();
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/integrations/mqtt/certificate") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Issue certificate" }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("no-store");
    await expect(
      page.getByRole("heading", { name: "Certificate issued" }),
    ).toBeVisible();
    const privateKey = page.getByLabel("Private key", { exact: true });
    await expect(privateKey).toHaveAttribute("type", "password");
    const { tlsKey } = (await response.json()) as { tlsKey: string };
    const keyLines = tlsKey
      .split("\n")
      .filter((line) => line.length > 24 && !line.startsWith("-----"));
    expect(keyLines.length > 0).toBe(true);
    registerSecretMarkers(keyLines);
    await page.getByRole("button", { name: "I have saved the key" }).click();
    await expect(privateKey).toHaveCount(0);
  } finally {
    expect((await apiCall(page, "DELETE", `${apiList}/${id}`)).status()).toBe(
      204,
    );
  }
});

test("application-scoped reader sees its application and cannot edit it", async ({
  page,
}) => {
  await signIn(page, fixture.users.scoped);
  await page.goto(list);
  await expect(
    page.getByRole("link", { name: fixture.scopedApplication.name }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Add application" })).toHaveCount(
    0,
  );
  await page
    .getByRole("link", { name: fixture.scopedApplication.name })
    .click();
  await expect(
    page.getByRole("link", { name: "Edit application" }),
  ).toHaveCount(0);
  await page.goto(`${scoped}/integrations`);
  await expect(page.getByText(/settings is read-only/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Configure HTTP" })).toHaveCount(
    0,
  );
  const result = await apiCall(page, "PATCH", `/api/v1${scoped}`, {
    description: "should be denied",
  });
  expect(result.status()).toBe(403);
});

test("application-scoped writer can edit but cannot create or delete applications", async ({
  page,
}) => {
  await signIn(page, fixture.users.scopedWriter);
  await page.goto(scoped);
  await expect(
    page.getByRole("button", { name: "Delete application" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Edit application" }).click();
  const description = `Updated by assigned writer ${unique()}`;
  await page.getByLabel("Description").fill(description);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(description)).toBeVisible();
  await page.goto(`${scoped}/integrations`);
  await expect(
    page.getByRole("link", { name: "Configure HTTP" }),
  ).toBeVisible();
  expect((await apiCall(page, "DELETE", `/api/v1${scoped}`)).status()).toBe(
    403,
  );
});

test("foreign application and integration paths fail closed", async ({
  page,
}) => {
  await signIn(page, fixture.users.other);
  await page.goto(`${scoped}/integrations`);
  await expect(
    page.getByRole("heading", { name: "Access denied" }),
  ).toBeVisible();
  expect(
    (await apiCall(page, "GET", `/api/v1${scoped}/integrations`)).status(),
  ).toBe(403);
  expect(
    (
      await apiCall(page, "PATCH", `/api/v1${scoped}`, {
        description: "denied",
      })
    ).status(),
  ).toBe(403);
});
