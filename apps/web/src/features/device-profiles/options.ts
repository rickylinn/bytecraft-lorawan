// Display labels for the v4.20.2 device profile enums. Values are the proto
// names the API uses; only the wording is ByteCraft's.
import type { DeviceProfileInput } from "@bytecraft/shared";

type Labels<K extends string> = Record<K, string>;

export const regionLabels: Labels<DeviceProfileInput["region"]> = {
  EU868: "EU868",
  US915: "US915",
  CN779: "CN779",
  EU433: "EU433",
  AU915: "AU915",
  CN470: "CN470",
  AS923: "AS923",
  AS923_2: "AS923-2",
  AS923_3: "AS923-3",
  AS923_4: "AS923-4",
  KR920: "KR920",
  IN865: "IN865",
  RU864: "RU864",
  ISM2400: "ISM2400 (2.4 GHz)",
};

export const macVersionLabels: Labels<DeviceProfileInput["macVersion"]> = {
  LORAWAN_1_0_0: "LoRaWAN 1.0.0",
  LORAWAN_1_0_1: "LoRaWAN 1.0.1",
  LORAWAN_1_0_2: "LoRaWAN 1.0.2",
  LORAWAN_1_0_3: "LoRaWAN 1.0.3",
  LORAWAN_1_0_4: "LoRaWAN 1.0.4",
  LORAWAN_1_1_0: "LoRaWAN 1.1.0",
};

export const revisionLabels: Labels<DeviceProfileInput["regParamsRevision"]> = {
  A: "A",
  B: "B",
  RP002_1_0_0: "RP002-1.0.0",
  RP002_1_0_1: "RP002-1.0.1",
  RP002_1_0_2: "RP002-1.0.2",
  RP002_1_0_3: "RP002-1.0.3",
  RP002_1_0_4: "RP002-1.0.4",
  RP002_1_0_5: "RP002-1.0.5",
};

export const codecLabels: Labels<DeviceProfileInput["payloadCodecRuntime"]> = {
  NONE: "None",
  CAYENNE_LPP: "Cayenne LPP",
  JS: "JavaScript functions",
};

export const measurementKindLabels: Labels<
  DeviceProfileInput["measurements"][string]["kind"]
> = {
  UNKNOWN: "Unknown / unset",
  COUNTER: "Counter",
  ABSOLUTE: "Absolute",
  GAUGE: "Gauge",
  STRING: "String",
};

export const cadPeriodicityLabels: Labels<
  DeviceProfileInput["relayCadPeriodicity"]
> = {
  SEC_1: "1 second",
  MS_500: "500 ms",
  MS_250: "250 ms",
  MS_100: "100 ms",
  MS_50: "50 ms",
  MS_20: "20 ms",
};

export const ackOffsetLabels: Labels<
  DeviceProfileInput["relaySecondChannelAckOffset"]
> = {
  KHZ_0: "0 kHz",
  KHZ_200: "200 kHz",
  KHZ_400: "400 kHz",
  KHZ_800: "800 kHz",
  KHZ_1600: "1600 kHz",
  KHZ_3200: "3200 kHz",
};

export const relayActivationLabels: Labels<
  DeviceProfileInput["relayEdActivationMode"]
> = {
  DISABLE_RELAY_MODE: "Disable relay mode",
  ENABLE_RELAY_MODE: "Enable relay mode",
  DYNAMIC: "Dynamic",
  END_DEVICE_CONTROLLED: "End-device controlled",
};

type AppLayer = DeviceProfileInput["appLayerParams"];
export const ts003Labels: Labels<AppLayer["ts003Version"]> = {
  TS003_NOT_IMPLEMENTED: "Not implemented",
  TS003_V100: "v1.0.0",
  TS003_v200: "v2.0.0",
};
export const ts004Labels: Labels<AppLayer["ts004Version"]> = {
  TS004_NOT_IMPLEMENTED: "Not implemented",
  TS004_V100: "v1.0.0",
  TS004_V200: "v2.0.0",
};
export const ts005Labels: Labels<AppLayer["ts005Version"]> = {
  TS005_NOT_IMPLEMENTED: "Not implemented",
  TS005_V100: "v1.0.0",
  TS005_V200: "v2.0.0",
};

/** Class B ping-slot periodicity n: one slot every 2^n seconds. */
export const pingSlotLabels = Array.from({ length: 8 }, (_, n) =>
  n === 0 ? "Every second" : `Every ${2 ** n} seconds`,
);

/** Relay smart-enable levels and bucket sizes (TS011 encodings). */
export const smartEnableLabels = ["8", "16", "32", "64"];
export const bucketSizeLabels = [
  "1 × reload rate",
  "2 × reload rate",
  "4 × reload rate",
  "12 × reload rate",
];

export function entries<K extends string>(labels: Labels<K>) {
  return Object.entries(labels) as [K, string][];
}
