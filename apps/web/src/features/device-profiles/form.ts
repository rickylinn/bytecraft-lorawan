// Device profile form model: validation, defaults and conversion to the
// Bytecraft contract. Kept free of UI imports so it is unit-testable.
import {
  deviceProfileInput,
  macVersions,
  measurementKinds,
  regParamsRevisions,
  regions,
} from "@bytecraft/shared";
import type {
  DeviceProfileDetail,
  DeviceProfileInput,
} from "@bytecraft/shared";
import { z } from "zod";

const oneOf = <T extends readonly string[]>(values: T, message: string) =>
  z.string().refine((value) => values.includes(value), message);

const unique = (keys: string[]) =>
  new Set(keys.map((key) => key.trim())).size === keys.length;

export const profileForm = deviceProfileInput
  .omit({
    region: true,
    macVersion: true,
    regParamsRevision: true,
    tags: true,
    measurements: true,
  })
  .extend({
    region: oneOf(regions, "Select a region."),
    macVersion: oneOf(macVersions, "Select the device's LoRaWAN version."),
    regParamsRevision: oneOf(
      regParamsRevisions,
      "Select the regional parameters revision.",
    ),
    tags: z
      .array(
        z.object({
          key: z.string().trim().min(1, "Enter a key.").max(100),
          value: z.string().max(255, "Use at most 255 characters."),
        }),
      )
      .max(50, "At most 50 tags.")
      .refine(
        (list) => unique(list.map((tag) => tag.key)),
        "Tag keys must be unique.",
      ),
    measurements: z
      .array(
        z.object({
          key: z
            .string()
            .trim()
            .min(1, "Enter the decoded field key.")
            .max(100),
          name: z.string().max(100, "Use at most 100 characters."),
          kind: z.enum(measurementKinds),
        }),
      )
      .max(100, "At most 100 measurements.")
      .refine(
        (list) => unique(list.map((item) => item.key)),
        "Measurement keys must be unique.",
      ),
  });
export type ProfileForm = z.infer<typeof profileForm>;

/**
 * Values for a new profile: ChirpStack's own form starts from the same
 * non-radio values. Region, LoRaWAN version and revision must be chosen;
 * radio parameters are never guessed (UI_SPEC).
 */
export const blank: ProfileForm = {
  name: "",
  description: "",
  region: "",
  regionConfigId: "",
  macVersion: "",
  regParamsRevision: "",
  adrAlgorithmId: "default",
  payloadCodecRuntime: "NONE",
  payloadCodecScript: "",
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
  tags: [],
  measurements: [],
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
};

export const CODEC_TEMPLATE = `// Runs inside ChirpStack, never in Bytecraft.
// Decode an uplink: input.bytes (number[]), input.fPort, input.variables.
function decodeUplink(input) {
  return { data: {} };
}

// Encode a downlink: input.data is the object to send.
function encodeDownlink(input) {
  return { fPort: 1, bytes: [] };
}
`;

export function fromProfile(profile: DeviceProfileDetail): ProfileForm {
  return {
    ...blank,
    ...Object.fromEntries(
      Object.keys(blank).map((key) => [
        key,
        profile[key as keyof DeviceProfileInput],
      ]),
    ),
    appLayerParams: { ...profile.appLayerParams },
    supportedUplinkDataRates: [...profile.supportedUplinkDataRates],
    tags: Object.entries(profile.tags).map(([key, value]) => ({ key, value })),
    measurements: Object.entries(profile.measurements).map(
      ([key, measurement]) => ({ key, ...measurement }),
    ),
  } as ProfileForm;
}

/** Contract body from validated form values. */
export function toInput(values: ProfileForm): DeviceProfileInput {
  return {
    ...values,
    name: values.name.trim(),
    region: values.region as DeviceProfileInput["region"],
    macVersion: values.macVersion as DeviceProfileInput["macVersion"],
    regParamsRevision:
      values.regParamsRevision as DeviceProfileInput["regParamsRevision"],
    supportedUplinkDataRates: [...values.supportedUplinkDataRates].sort(
      (a, b) => a - b,
    ),
    tags: Object.fromEntries(
      values.tags.map((tag) => [tag.key.trim(), tag.value]),
    ),
    measurements: Object.fromEntries(
      values.measurements.map((item) => [
        item.key.trim(),
        { name: item.name, kind: item.kind },
      ]),
    ),
  };
}

/** Only the fields whose value differs from the stored profile (ADR 049). */
export function changedFields(
  next: DeviceProfileInput,
  stored: DeviceProfileInput,
): Partial<DeviceProfileInput> {
  return Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) =>
        JSON.stringify(value) !==
        JSON.stringify(stored[key as keyof DeviceProfileInput]),
    ),
  ) as Partial<DeviceProfileInput>;
}
