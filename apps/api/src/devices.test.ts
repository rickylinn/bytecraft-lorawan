import { randomBytes } from "node:crypto";
import { expect, test, vi } from "vitest";
import { ChirpStackError, MacVersion } from "@bytecraft/chirpstack-client";
import type { ChirpStackUser, Device } from "@bytecraft/chirpstack-client";
import { createApp, testOptions } from "./app.ts";
import type { Upstream } from "./app.ts";

const tenant = "5b1f1bc9-dc68-45e7-abbb-e16a134199ad";
const applicationId = "ad05038b-9de9-47ee-8b2d-4b81cafbefab";
const destination = "55fb1cf6-dbc9-4a04-8287-bd88950112f2";
const profile = "58e4e353-a342-4d68-8abe-e496e55bd7c5";
const foreignProfile = "fe9598e7-db39-4ebd-9c2c-ee9f83b7c7a2";
const foreignTenant = "84eb194f-b8da-49e7-a247-df99c1d2754e";
const eui = "02c548bdc91e1a91";
const missing = "02c548bdc91e1a92";
const origin = testOptions.publicOrigin;
const list = `/api/v1/tenants/${tenant}/applications/${applicationId}/devices`;
const path = `${list}/${eui}`;
const confirm = { confirm: true };

async function fixture() {
  const root = randomBytes(16).toString("hex");
  const key = randomBytes(16).toString("hex");
  const variable = randomBytes(18).toString("hex");
  let device: Device = {
    devEui: eui,
    applicationId,
    deviceProfileId: profile,
    name: "Fixture device",
    description: "Preserve configuration",
    joinEui: "0000000000000000",
    skipFcntCheck: false,
    isDisabled: true,
    tags: { site: "dock", legacy: "z".repeat(256) },
    variables: { preserved: variable, replace: "old" },
  };
  const user = {
    profile: vi.fn(async () => ({
      user: {
        id: "f58cfd43-dd13-4f40-8599-a348e4f9a696",
        email: "fixture@example.invalid",
        isActive: true,
        isAdmin: false,
      },
      tenants: [
        {
          tenantId: tenant,
          isAdmin: false,
          isGatewayAdmin: false,
          isDeviceAdmin: false,
        },
      ],
      applications: [
        { applicationId, isReadOnly: false },
        { applicationId: destination, isReadOnly: true },
      ],
      deviceProfiles: [],
    })),
    getApplication: vi.fn(async (id: string) => ({
      application: { id, tenantId: tenant },
    })),
    getDevice: vi.fn(async (id: string) => {
      if (id !== eui) throw new ChirpStackError(7);
      return { device: structuredClone(device) };
    }),
    getDeviceProfile: vi.fn(async (id: string) => ({
      deviceProfile: {
        id,
        tenantId: id === foreignProfile ? foreignTenant : tenant,
        name: "Fixture profile",
        supportsOtaa: false,
        macVersion: MacVersion.LORAWAN_1_0_4,
      },
    })),
    createDevice: vi.fn(async () => ({})),
    updateDevice: vi.fn(async (next: Device) => {
      device = next;
      return {};
    }),
    getDeviceKeys: vi.fn(async () => ({
      deviceKeys: {
        devEui: eui,
        nwkKey: root,
        appKey: "0".repeat(32),
        genAppKey: "0".repeat(32),
      },
    })),
    getDeviceActivation: vi.fn(async () => ({
      deviceActivation: {
        devEui: eui,
        devAddr: "01234567",
        appSKey: key,
        nwkSEncKey: key,
        sNwkSIntKey: key,
        fNwkSIntKey: key,
        fCntUp: 3,
        nFCntDown: 1,
        aFCntDown: 2,
      },
      joinServerContext: { sessionKeyId: key },
    })),
    enqueueDeviceDownlink: vi.fn(async () => {
      throw new ChirpStackError(4);
    }),
    deleteDevice: vi.fn(async () => ({})),
  };
  const upstream: Upstream = {
    check: vi.fn(),
    close: vi.fn(),
    settings: vi.fn(),
    login: vi.fn(async () => user as unknown as ChirpStackUser),
  };
  const app = createApp(upstream, testOptions);
  const login = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    headers: { origin },
    payload: { email: "fixture@example.invalid", password: "lab-fixture" },
  });
  expect(login.statusCode).toBe(200);
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  const csrf = login.json().session.csrfToken as string;
  const call = (
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: object,
    session = true,
  ) =>
    app.inject({
      method,
      url,
      headers: { cookie, origin, ...(session && { "x-csrf-token": csrf }) },
      ...(payload && { payload }),
    });
  return { app, user, call, variable, root, key };
}

test("ordinary device reads omit all sensitive values and reveal requires confirmation and CSRF", async () => {
  const { app, call, user, variable, root, key } = await fixture();
  try {
    const responses = await Promise.all([
      call("GET", path),
      call("GET", `${path}/keys`),
      call("GET", `${path}/activation`),
    ]);
    expect(responses.map((res) => res.statusCode)).toEqual([200, 200, 200]);
    for (const result of responses) {
      expect(
        [root, key, variable].every((value) => !result.body.includes(value)),
      ).toBe(true);
      expect(result.headers["cache-control"]).toBe("no-store");
    }
    expect(responses[0]?.json().variableNames).toEqual([
      "preserved",
      "replace",
    ]);
    expect(
      (await call("POST", `${path}/keys/reveal`, confirm, false)).statusCode,
    ).toBe(403);
    expect((await call("POST", `${path}/keys/reveal`, {})).statusCode).toBe(
      400,
    );
    expect(user.getDeviceKeys).toHaveBeenCalledTimes(1);
    const explicit = await call("POST", `${path}/keys/reveal`, confirm);
    expect(explicit.json().nwkKey === root).toBe(true);
    expect(explicit.headers["cache-control"]).toBe("no-store");
    const activated = await call("POST", `${path}/activation/reveal`, confirm);
    expect(activated.json().appSKey).toBeNull();
    expect(Object.hasOwn(activated.json(), "joinServerContext")).toBe(false);
  } finally {
    await app.close();
  }
});

test("concurrent patches preserve unrelated fields and merge write-only variable values", async () => {
  const { app, call, user, variable } = await fixture();
  try {
    const [a, b] = await Promise.all([
      call("PATCH", path, { description: "Updated" }),
      call("PATCH", path, { setVariables: { replace: "new" } }),
    ]);
    expect([a.statusCode, b.statusCode]).toEqual([204, 204]);
    const updated = user.updateDevice.mock.calls.at(-1)?.[0];
    expect(updated?.description).toBe("Updated");
    expect(updated?.tags).toEqual({ site: "dock", legacy: "z".repeat(256) });
    expect(updated?.variables.preserved === variable).toBe(true);
    expect(updated?.variables.replace).toBe("new");
    expect(
      (await call("PATCH", path, { removeVariables: ["preserved"] }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await call("PATCH", path, {
          removeVariables: ["preserved"],
          ...confirm,
        })
      ).statusCode,
    ).toBe(204);
    expect(user.updateDevice.mock.calls.at(-1)?.[0].variables).toEqual({
      replace: "new",
    });
  } finally {
    await app.close();
  }
});

test("cross-tenant assignments, read-only destinations and wrong parents fail before writes", async () => {
  const { app, call, user } = await fixture();
  try {
    expect(
      (
        await call("PATCH", path, {
          deviceProfileId: foreignProfile,
          ...confirm,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await call("PATCH", path, { applicationId: destination, ...confirm }))
        .statusCode,
    ).toBe(403);
    const wrong = path.replace(applicationId, destination);
    expect((await call("DELETE", wrong, confirm)).statusCode).toBe(404);
    expect(user.updateDevice).not.toHaveBeenCalled();
    expect(user.deleteDevice).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test("bulk updates return per-device denial and queue validation never replays a timed-out enqueue", async () => {
  const { app, call, user } = await fixture();
  try {
    const batch = await call("POST", `${list}/bulk-state`, {
      ...confirm,
      devEuis: [eui, missing],
      isDisabled: false,
    });
    expect(batch.json()).toEqual({
      items: [
        { devEui: eui, error: null },
        { devEui: missing, error: "ACCESS_DENIED" },
      ],
    });
    const queue = `${path}/queue`;
    const body = {
      ...confirm,
      confirmed: true,
      expiresAt: null,
      encryptedFrameCounter: null,
      payload: { format: "hex", value: "0102" },
    };
    expect(
      (await call("POST", queue, { ...body, fPort: 256 })).statusCode,
    ).toBe(400);
    expect(
      (
        await call("POST", queue, {
          ...body,
          fPort: 1,
          payload: { format: "hex", value: "123" },
        })
      ).statusCode,
    ).toBe(400);
    expect(user.enqueueDeviceDownlink).not.toHaveBeenCalled();
    expect((await call("POST", queue, { ...body, fPort: 1 })).statusCode).toBe(
      504,
    );
    expect(user.enqueueDeviceDownlink).toHaveBeenCalledTimes(1);
    expect(user.enqueueDeviceDownlink).toHaveBeenCalledWith(
      expect.objectContaining({
        fPort: 1,
        isPending: false,
        data: Buffer.from([1, 2]),
      }),
      expect.anything(),
    );
  } finally {
    await app.close();
  }
});
