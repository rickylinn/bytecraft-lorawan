// Unit tier for M6 application and integration routes with a mocked
// upstream. Real ChirpStack behaviour (authorization, application links,
// round trips) is covered by the integration and stack suites.
import {
  ChirpStackError,
  Encoding,
  InfluxDbPrecision,
  InfluxDbVersion,
  IntegrationKind,
} from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  IntegrationMessages,
  IntegrationName,
} from "@bytecraft/chirpstack-client";
import { expect, test, vi } from "vitest";
import { createApp, testOptions } from "./app.ts";
import type { Upstream } from "./app.ts";

const grpc = {
  PERMISSION_DENIED: 7,
  NOT_FOUND: 5,
  ALREADY_EXISTS: 6,
} as const;
const ORIGIN = testOptions.publicOrigin;
const TENANT = "86de573b-6d80-4f7d-b022-7a5784c5a60e";
const ELSEWHERE = "0d6f0c6c-1bd1-4b0a-84a0-a2fd84c2b4c0";
const APP = "5f0c7a52-0f7e-4c42-9a51-8f6f1c0d2e11";
const BASE = `/api/v1/tenants/${TENANT}/applications`;
const ONE = `${BASE}/${APP}`;
const STAMP = new Date("2026-12-10T10:00:00Z");
/** Credential values that must never leave the BFF. */
const SECRETS = {
  header: "Bearer header-secret-7f3a",
  influx: "influx-password-91c2",
  aws: "aws-secret-key-55d0",
};

const storedIntegrations: Partial<{
  [K in IntegrationName]: IntegrationMessages[K];
}> = {
  http: {
    applicationId: APP,
    encoding: Encoding.PROTOBUF,
    eventEndpointUrl: "https://hooks.example.invalid/up",
    headers: { Authorization: SECRETS.header, "X-Site": "dock-4" },
  },
  influxdb: {
    applicationId: APP,
    endpoint: "https://influx.example.invalid/write",
    db: "lora",
    username: "writer",
    password: SECRETS.influx,
    retentionPolicyName: "",
    precision: InfluxDbPrecision.MS,
    version: InfluxDbVersion.INFLUXDB_1,
    token: "",
    organization: "",
    bucket: "",
  },
  "aws-sns": {
    applicationId: APP,
    encoding: Encoding.JSON,
    region: "eu-west-1",
    accessKeyId: "AKIAEXAMPLEONLY",
    secretAccessKey: SECRETS.aws,
    topicArn: "arn:aws:sns:eu-west-1:000000000000:lora",
  },
};

function fakeUser(owner: string) {
  return {
    profile: vi.fn(async () => ({
      user: {
        id: "4a0a2fd8-4c2b-4c0e-9d6f-0c6c1bd1b0a1",
        email: "ops@example.invalid",
        isAdmin: true,
        isActive: true,
        note: "",
      },
      tenants: [],
      applications: [],
      deviceProfiles: [],
    })),
    getApplication: vi.fn(async (id: string) => ({
      application: {
        id,
        tenantId: owner,
        name: "Cold chain",
        description: "kept",
        tags: { site: "dock-4" },
      },
      createdAt: STAMP,
      updatedAt: STAMP,
      measurementKeys: ["temperature", "battery"],
    })),
    listApplications: vi.fn(async () => ({
      totalCount: 1,
      result: [
        {
          id: APP,
          name: "Cold chain",
          description: "kept",
          createdAt: STAMP,
          updatedAt: STAMP,
        },
      ],
    })),
    createApplication: vi.fn(async () => ({ id: APP })),
    updateApplication: vi.fn(async () => ({})),
    deleteApplication: vi.fn(async () => ({})),
    listIntegrations: vi.fn(async () => ({
      totalCount: 3,
      result: [
        { kind: IntegrationKind.MQTT_GLOBAL },
        { kind: IntegrationKind.INFLUX_DB },
        { kind: IntegrationKind.HTTP },
      ],
    })),
    listApplicationDeviceProfiles: vi.fn(async () => ({ result: [] })),
    listApplicationDeviceTags: vi.fn(async () => ({ result: [] })),
    getIntegration: vi.fn(async (kind: IntegrationName) => {
      const found = storedIntegrations[kind];
      if (!found) throw new ChirpStackError(grpc.NOT_FOUND);
      return structuredClone(found);
    }),
    createIntegration: vi.fn(async () => ({})),
    updateIntegration: vi.fn(async () => ({})),
    deleteIntegration: vi.fn(async () => ({})),
    generateMqttIntegrationClientCertificate: vi.fn(async () => ({
      tlsCert: "CERT",
      tlsKey: "KEY",
      caCert: "CA",
      expiresAt: STAMP,
    })),
  };
}

async function signedIn(
  options: { owner?: string; mqttCertificates?: boolean } = {},
) {
  const user = fakeUser(options.owner ?? TENANT);
  const upstream = {
    check: vi.fn(),
    close: vi.fn(),
    settings: vi.fn(),
    login: vi.fn(async () => user as unknown as ChirpStackUser),
  };
  const app = createApp(upstream as unknown as Upstream, {
    ...testOptions,
    mqttCertificates: options.mqttCertificates ?? false,
  });
  const login = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    headers: { "content-type": "application/json", origin: ORIGIN },
    payload: { email: "ops@example.invalid", password: "pw" },
  });
  expect(login.statusCode).toBe(200);
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  const csrf = login.json().session.csrfToken as string;
  const call = (
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      headers: {
        cookie,
        origin: ORIGIN,
        ...(method !== "GET" ? { "x-csrf-token": csrf } : {}),
        ...(payload !== undefined
          ? { "content-type": "application/json" }
          : {}),
      },
      ...(payload !== undefined ? { payload } : {}),
    });
  return { app, user, call };
}

/** The message passed in the n-th call of a mocked write (argument index). */
const arg = (write: { mock: { calls: unknown[][] } }, index = 0, call = 0) =>
  write.mock.calls[call]![index] as Record<string, unknown>;

test("lists the tenant's applications as ChirpStack filters them", async () => {
  const { app, user, call } = await signedIn();
  try {
    const response = await call("GET", `${BASE}?limit=10&search=cold`);
    expect(response.statusCode).toBe(200);
    expect(user.listApplications).toHaveBeenCalledWith(
      TENANT,
      { limit: 10, offset: 0, search: "cold" },
      expect.anything(),
    );
    expect(response.json()).toEqual({
      items: [
        {
          id: APP,
          name: "Cold chain",
          description: "kept",
          createdAt: STAMP.toISOString(),
          updatedAt: STAMP.toISOString(),
        },
      ],
      totalCount: 1,
      limit: 10,
      offset: 0,
    });
  } finally {
    await app.close();
  }
});

test("creates, reads and merges application changes", async () => {
  const { app, user, call } = await signedIn();
  try {
    const created = await call("POST", BASE, {
      name: " Reefers ",
      description: "",
      tags: { site: "north" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ id: APP });
    expect(arg(user.createApplication)).toEqual({
      id: "",
      tenantId: TENANT,
      name: "Reefers",
      description: "",
      tags: { site: "north" },
    });

    const detail = (await call("GET", ONE)).json();
    expect(detail).toMatchObject({
      tenantId: TENANT,
      tags: { site: "dock-4" },
      measurementKeys: ["battery", "temperature"],
    });

    // Only the name changes; description and tags are written back.
    const patched = await call("PATCH", ONE, { name: "Reefers" });
    expect(patched.statusCode).toBe(200);
    expect(arg(user.updateApplication)).toEqual({
      id: APP,
      tenantId: TENANT,
      name: "Reefers",
      description: "kept",
      tags: { site: "dock-4" },
    });
  } finally {
    await app.close();
  }
});

test("application input is validated before any upstream call", async () => {
  const { app, user, call } = await signedIn();
  try {
    for (const body of [
      { name: "", description: "", tags: {} },
      { name: "x", description: "", tags: {}, tenantId: ELSEWHERE },
      { name: "x".repeat(101), description: "", tags: {} },
      { name: "x", description: "", tags: { "": "v" } },
    ]) {
      expect((await call("POST", BASE, body)).statusCode).toBe(400);
    }
    expect((await call("PATCH", ONE, {})).statusCode).toBe(400);
    expect((await call("PATCH", ONE, { id: APP })).statusCode).toBe(400);
    expect(user.createApplication).not.toHaveBeenCalled();
    expect(user.updateApplication).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("an application of another tenant is 404 under this tenant's path", async () => {
  const { app, user, call } = await signedIn({ owner: ELSEWHERE });
  try {
    for (const [method, url, body] of [
      ["GET", ONE],
      ["PATCH", ONE, { name: "x" }],
      ["DELETE", ONE],
      ["GET", `${ONE}/integrations`],
      ["GET", `${ONE}/integrations/http`],
      ["DELETE", `${ONE}/integrations/http`],
    ] as const) {
      const response = await call(method, url, body);
      expect(response.statusCode, `${method} ${url}`).toBe(404);
    }
    expect(user.updateApplication).not.toHaveBeenCalled();
    expect(user.deleteApplication).not.toHaveBeenCalled();
    expect(user.getIntegration).not.toHaveBeenCalled();
    expect(user.deleteIntegration).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("ChirpStack's denial passes through unchanged", async () => {
  const { app, user, call } = await signedIn();
  try {
    user.deleteApplication.mockRejectedValueOnce(
      new ChirpStackError(grpc.PERMISSION_DENIED),
    );
    expect((await call("DELETE", ONE)).statusCode).toBe(403);
  } finally {
    await app.close();
  }
});

test("lists configured integrations and MQTT certificate availability", async () => {
  const { app, call } = await signedIn({ mqttCertificates: true });
  try {
    expect((await call("GET", `${ONE}/integrations`)).json()).toEqual({
      configured: ["http", "influxdb"],
      mqtt: { certificates: true },
    });
  } finally {
    await app.close();
  }
});

test("integration reads never return credentials", async () => {
  const { app, call } = await signedIn();
  try {
    const http = await call("GET", `${ONE}/integrations/http`);
    expect(http.json()).toEqual({
      kind: "http",
      config: {
        encoding: "PROTOBUF",
        eventEndpointUrl: "https://hooks.example.invalid/up",
      },
      secrets: { Authorization: true, "X-Site": true },
    });
    const influx = await call("GET", `${ONE}/integrations/influxdb`);
    expect(influx.json()).toMatchObject({
      config: { version: "INFLUXDB_1", precision: "MS", db: "lora" },
      secrets: { password: true, token: false },
    });
    const aws = await call("GET", `${ONE}/integrations/aws-sns`);
    expect(aws.json().secrets).toEqual({
      accessKeyId: true,
      secretAccessKey: true,
    });
    for (const response of [http, influx, aws]) {
      for (const value of Object.values(SECRETS)) {
        expect(response.body).not.toContain(value);
      }
      expect(response.body).not.toContain("AKIAEXAMPLEONLY");
    }
    expect((await call("GET", `${ONE}/integrations/blynk`)).statusCode).toBe(
      404,
    );
  } finally {
    await app.close();
  }
});

test("integration updates keep every credential and field not sent", async () => {
  const { app, user, call } = await signedIn();
  try {
    const aws = await call("PATCH", `${ONE}/integrations/aws-sns`, {
      config: { region: "eu-central-1" },
    });
    expect(aws.statusCode).toBe(200);
    expect(arg(user.updateIntegration, 0)).toBe("aws-sns");
    expect(arg(user.updateIntegration, 1)).toEqual({
      ...storedIntegrations["aws-sns"],
      region: "eu-central-1",
    });

    // A header set: null keeps the stored value, a string replaces it, and
    // headers left out are removed.
    const http = await call("PATCH", `${ONE}/integrations/http`, {
      secrets: { headers: { Authorization: null, "X-Env": "lab" } },
    });
    expect(http.statusCode).toBe(200);
    expect(arg(user.updateIntegration, 1, 1)).toEqual({
      ...storedIntegrations.http,
      headers: { Authorization: SECRETS.header, "X-Env": "lab" },
    });

    // An empty optional credential clears it; an omitted one is kept.
    await call("PATCH", `${ONE}/integrations/influxdb`, {
      config: { version: "INFLUXDB_2", organization: "ops", bucket: "lora" },
      secrets: { token: "new-token" },
    });
    expect(arg(user.updateIntegration, 1, 2)).toMatchObject({
      version: InfluxDbVersion.INFLUXDB_2,
      password: SECRETS.influx,
      token: "new-token",
      db: "lora",
    });
  } finally {
    await app.close();
  }
});

test("integration input is validated before any upstream write", async () => {
  const { app, user, call } = await signedIn();
  try {
    const bad: [string, object][] = [
      // Not an http(s) URL, or credentials inside it.
      [
        "http",
        {
          config: { encoding: "JSON", eventEndpointUrl: "ftp://x.invalid" },
          secrets: { headers: {} },
        },
      ],
      [
        "http",
        {
          config: {
            encoding: "JSON",
            eventEndpointUrl: "https://u:p@x.invalid",
          },
          secrets: { headers: {} },
        },
      ],
      // A header value with a line break; a new header without a value.
      [
        "http",
        {
          config: { encoding: "JSON", eventEndpointUrl: "https://x.invalid" },
          secrets: { headers: { A: "x\r\nB: y" } },
        },
      ],
      [
        "http",
        {
          config: { encoding: "JSON", eventEndpointUrl: "https://x.invalid" },
          secrets: { headers: { A: null } },
        },
      ],
      // Required credentials, JSON credentials, form rules.
      ["blynk", { config: {}, secrets: {} }],
      [
        "gcp-pub-sub",
        {
          config: { encoding: "JSON", projectId: "p", topicName: "t" },
          secrets: { credentialsFile: "not json" },
        },
      ],
      [
        "influxdb",
        {
          config: {
            version: "INFLUXDB_1",
            endpoint: "https://x.invalid/write",
            db: "",
            username: "",
            retentionPolicyName: "",
            precision: "NS",
            organization: "",
            bucket: "",
          },
          secrets: {},
        },
      ],
      [
        "ifttt",
        {
          config: {
            arbitraryJson: false,
            eventPrefix: "bad prefix",
            uplinkValues: [],
          },
          secrets: { key: "k" },
        },
      ],
      [
        "ifttt",
        {
          config: {
            arbitraryJson: false,
            eventPrefix: "",
            uplinkValues: ["a", "b", "c"],
          },
          secrets: { key: "k" },
        },
      ],
      // Unknown fields are refused.
      [
        "thingsboard",
        {
          config: { server: "https://tb.example.invalid", token: "x" },
          secrets: {},
        },
      ],
    ];
    for (const [kind, body] of bad) {
      const response = await call("POST", `${ONE}/integrations/${kind}`, body);
      expect(response.statusCode, `${kind} ${JSON.stringify(body)}`).toBe(400);
    }
    expect(
      (await call("POST", `${ONE}/integrations/lora-cloud`, {})).statusCode,
    ).toBe(400);
    expect(
      (await call("PATCH", `${ONE}/integrations/http`, {})).statusCode,
    ).toBe(400);
    expect(user.createIntegration).not.toHaveBeenCalled();
    expect(user.updateIntegration).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("creates an integration from defaults and reports a duplicate", async () => {
  const { app, user, call } = await signedIn();
  try {
    const created = await call("POST", `${ONE}/integrations/http`, {
      config: {
        encoding: "JSON",
        eventEndpointUrl: "https://hooks.example.invalid/up",
      },
      secrets: { headers: { Authorization: SECRETS.header } },
    });
    expect(created.statusCode).toBe(201);
    expect(created.body).not.toContain(SECRETS.header);
    expect(arg(user.createIntegration, 1)).toEqual({
      applicationId: APP,
      encoding: Encoding.JSON,
      eventEndpointUrl: "https://hooks.example.invalid/up",
      headers: { Authorization: SECRETS.header },
    });

    user.createIntegration.mockRejectedValueOnce(
      new ChirpStackError(grpc.ALREADY_EXISTS),
    );
    const duplicate = await call("POST", `${ONE}/integrations/http`, {
      config: {
        encoding: "JSON",
        eventEndpointUrl: "https://hooks.example.invalid/up",
      },
      secrets: { headers: {} },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.message).toMatch(/already has/);
  } finally {
    await app.close();
  }
});

test("MQTT certificates are opt-in and never cached", async () => {
  const off = await signedIn();
  try {
    const response = await off.call(
      "POST",
      `${ONE}/integrations/mqtt/certificate`,
      {},
    );
    expect(response.statusCode).toBe(501);
    expect(
      off.user.generateMqttIntegrationClientCertificate,
    ).not.toHaveBeenCalled();
  } finally {
    await off.app.close();
  }
  const on = await signedIn({ mqttCertificates: true });
  try {
    const response = await on.call(
      "POST",
      `${ONE}/integrations/mqtt/certificate`,
      {},
    );
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({
      tlsCert: "CERT",
      tlsKey: "KEY",
      caCert: "CA",
      expiresAt: STAMP.toISOString(),
    });
  } finally {
    await on.app.close();
  }
});
