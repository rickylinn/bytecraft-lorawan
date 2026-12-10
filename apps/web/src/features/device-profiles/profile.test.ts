import { deviceProfileInput } from "@bytecraft/shared";
import type { DeviceProfileInput } from "@bytecraft/shared";
import { expect, test } from "vitest";
import { changedFields, toInput } from "./form";
import { profileRights } from "./rights";

const TENANT = "86de573b-6d80-4f7d-b022-7a5784c5a60e";
const LINKED = "5f0c7a52-0f7e-4c42-9a51-8f6f1c0d2e11";

const stored: DeviceProfileInput = deviceProfileInput.parse({
  name: "Cold room sensor",
  description: "",
  region: "EU868",
  regionConfigId: "",
  macVersion: "LORAWAN_1_0_3",
  regParamsRevision: "RP002_1_0_3",
  adrAlgorithmId: "default",
  payloadCodecRuntime: "JS",
  payloadCodecScript: "function decodeUplink() {}",
  flushQueueOnActivate: true,
  uplinkInterval: 3600,
  deviceStatusReqInterval: 1,
  supportsOtaa: true,
  supportsClassB: false,
  supportsClassC: false,
  classBTimeout: 0,
  classBPingSlotPeriodicity: 0,
  classBPingSlotDr: 0,
  classBPingSlotFreq: 0,
  classBDownlinkOnly: false,
  classCTimeout: 0,
  abpRx1Delay: 0,
  abpRx1DrOffset: 0,
  abpRx2Dr: 0,
  abpRx2Freq: 0,
  tags: { site: "dock-4" },
  measurements: { temperature: { name: "Temperature", kind: "GAUGE" } },
  autoDetectMeasurements: true,
  isRelay: false,
  isRelayEd: false,
  relayEdRelayOnly: false,
  relayEnabled: false,
  relayCadPeriodicity: "SEC_1",
  relayDefaultChannelIndex: 0,
  relaySecondChannelFreq: 0,
  relaySecondChannelDr: 0,
  relaySecondChannelAckOffset: "KHZ_0",
  relayEdActivationMode: "DISABLE_RELAY_MODE",
  relayEdSmartEnableLevel: 0,
  relayEdBackOff: 0,
  relayEdUplinkLimitBucketSize: 0,
  relayEdUplinkLimitReloadRate: 0,
  relayJoinReqLimitReloadRate: 0,
  relayNotifyLimitReloadRate: 0,
  relayGlobalUplinkLimitReloadRate: 0,
  relayOverallLimitReloadRate: 0,
  relayJoinReqLimitBucketSize: 0,
  relayNotifyLimitBucketSize: 0,
  relayGlobalUplinkLimitBucketSize: 0,
  relayOverallLimitBucketSize: 0,
  allowRoaming: false,
  rx1Delay: 0,
  appLayerParams: {
    ts003Version: "TS003_NOT_IMPLEMENTED",
    ts003FPort: 202,
    ts004Version: "TS004_NOT_IMPLEMENTED",
    ts004FPort: 201,
    ts005Version: "TS005_NOT_IMPLEMENTED",
    ts005FPort: 200,
  },
  supportedUplinkDataRates: [],
});

test("an edit sends only the fields that changed", () => {
  expect(changedFields(stored, stored)).toEqual({});
  expect(
    changedFields(
      { ...stored, name: "Renamed", tags: { site: "dock-5" } },
      stored,
    ),
  ).toEqual({ name: "Renamed", tags: { site: "dock-5" } });
  // Nested values compare by content, not identity.
  expect(
    changedFields(
      { ...stored, appLayerParams: { ...stored.appLayerParams } },
      stored,
    ),
  ).toEqual({});
});

test("form rows become the contract's maps, trimmed and ordered", () => {
  const input = toInput({
    ...stored,
    name: "  Spaced  ",
    supportedUplinkDataRates: [5, 0, 3],
    tags: [{ key: " site ", value: "dock-4" }],
    measurements: [{ key: "temperature ", name: "Temp", kind: "GAUGE" }],
  });
  expect(input).toMatchObject({
    name: "Spaced",
    supportedUplinkDataRates: [0, 3, 5],
    tags: { site: "dock-4" },
    measurements: { temperature: { name: "Temp", kind: "GAUGE" } },
  });
  expect(deviceProfileInput.safeParse(input).success).toBe(true);
});

test("button hints follow the v4.20.2 device profile rules", () => {
  const member = {
    globalAdmin: false,
    member: true,
    tenantAdmin: false,
    gatewayAdmin: false,
    deviceAdmin: false,
  };
  const none = { create: false, edit: false, remove: false };
  // Tenant profiles: device administrators do everything.
  expect(
    profileRights(TENANT, false, { ...member, deviceAdmin: true }, [], LINKED),
  ).toEqual({ create: true, edit: true, remove: true });
  // A profile link allows updating that profile only.
  expect(profileRights(TENANT, false, member, [LINKED], LINKED)).toEqual({
    create: false,
    edit: true,
    remove: false,
  });
  expect(profileRights(TENANT, false, member, [LINKED], TENANT)).toEqual(none);
  expect(profileRights(TENANT, false, member, [], LINKED)).toEqual(none);
  // Global profiles: global administrators only, even for tenant admins.
  expect(
    profileRights(
      null,
      false,
      { ...member, tenantAdmin: true, deviceAdmin: true },
      [],
      LINKED,
    ),
  ).toEqual(none);
  expect(profileRights(null, true, undefined, [], LINKED)).toEqual({
    create: true,
    edit: true,
    remove: true,
  });
});
