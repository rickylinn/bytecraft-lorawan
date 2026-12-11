// Device profile mapping between the pinned v4.20.2 protobuf shapes and the
// ByteCraft contract. Enums travel by their proto names. An update always
// starts from the stored upstream message, so fields ByteCraft does not edit
// (vendor-catalog links, firmware) are written back unchanged (ADR 049).
import {
  CadPeriodicity,
  CodecRuntime,
  DeviceProfile as DeviceProfileMessage,
  MacVersion,
  MeasurementKind,
  RegParamsRevision,
  Region,
  RelayModeActivation,
  SecondChAckOffset,
  Ts003Version,
  Ts004Version,
  Ts005Version,
} from "@bytecraft/chirpstack-client";
import type {
  DeviceProfile,
  DeviceProfileListItem,
  GetDeviceProfileDeviceResponse,
  GetDeviceProfileResponse,
  GetDeviceProfileVendorResponse,
  ListDeviceProfileDevicesResponse,
  ListDeviceProfileVendorsResponse,
  ListDeviceProfilesResponse,
  GetRegionResponse,
  ListRegionsResponse,
} from "@bytecraft/chirpstack-client";
import {
  deviceProfileDetail,
  deviceProfileList,
  profileDeviceDetail,
  profileDeviceList,
  profileVendor,
  profileVendorList,
  regionDetail,
  regionOptions,
} from "@bytecraft/shared";
import type {
  DeviceProfileDetail,
  DeviceProfileInput,
  DeviceProfileList,
  DeviceProfileSummary,
  ProfileDeviceDetail,
  ProfileDeviceList,
  ProfileVendor,
  ProfileVendorList,
  RegionDetail,
  RegionOptions,
} from "@bytecraft/shared";
import { AppError } from "./http/errors.ts";

type Enum = Record<string, string | number>;

const upstreamShape = () =>
  new AppError(
    502,
    "UPSTREAM_ERROR",
    "ChirpStack returned a device profile ByteCraft cannot read.",
  );

/** Proto enum value to its name; an unknown value is an upstream mismatch. */
export function nameOf<T extends string>(values: Enum, value: number): T {
  const found = values[value];
  if (typeof found !== "string" || found === "UNRECOGNIZED") {
    throw upstreamShape();
  }
  return found as T;
}

export function valueOf(values: Enum, name: string): number {
  const found = values[name];
  if (typeof found !== "number") {
    throw new AppError(400, "VALIDATION_ERROR", "Unknown option value.");
  }
  return found;
}

const iso = (value: Date | undefined) => value?.toISOString() ?? null;
const orNull = (value: string) => (value === "" ? null : value);

const defaultAppLayer = {
  ts003Version: 0,
  ts003FPort: 0,
  ts004Version: 0,
  ts004FPort: 0,
  ts005Version: 0,
  ts005FPort: 0,
};

/** The editable fields of a stored profile, in contract form. */
export function editableFields(profile: DeviceProfile): DeviceProfileInput {
  const app = profile.appLayerParams ?? defaultAppLayer;
  return {
    name: profile.name,
    description: profile.description,
    region: nameOf(Region, profile.region),
    regionConfigId: profile.regionConfigId,
    macVersion: nameOf(MacVersion, profile.macVersion),
    regParamsRevision: nameOf(RegParamsRevision, profile.regParamsRevision),
    adrAlgorithmId: profile.adrAlgorithmId,
    payloadCodecRuntime: nameOf(CodecRuntime, profile.payloadCodecRuntime),
    payloadCodecScript: profile.payloadCodecScript,
    flushQueueOnActivate: profile.flushQueueOnActivate,
    uplinkInterval: profile.uplinkInterval,
    deviceStatusReqInterval: profile.deviceStatusReqInterval,
    supportsOtaa: profile.supportsOtaa,
    supportsClassB: profile.supportsClassB,
    supportsClassC: profile.supportsClassC,
    classBTimeout: profile.classBTimeout,
    classBPingSlotPeriodicity: profile.classBPingSlotPeriodicity,
    classBPingSlotDr: profile.classBPingSlotDr,
    classBPingSlotFreq: profile.classBPingSlotFreq,
    classBDownlinkOnly: profile.classBDownlinkOnly,
    classCTimeout: profile.classCTimeout,
    abpRx1Delay: profile.abpRx1Delay,
    abpRx1DrOffset: profile.abpRx1DrOffset,
    abpRx2Dr: profile.abpRx2Dr,
    abpRx2Freq: profile.abpRx2Freq,
    tags: { ...profile.tags },
    measurements: Object.fromEntries(
      Object.entries(profile.measurements).map(([key, measurement]) => [
        key,
        {
          name: measurement.name,
          kind: nameOf(MeasurementKind, measurement.kind),
        },
      ]),
    ),
    autoDetectMeasurements: profile.autoDetectMeasurements,
    isRelay: profile.isRelay,
    isRelayEd: profile.isRelayEd,
    relayEdRelayOnly: profile.relayEdRelayOnly,
    relayEnabled: profile.relayEnabled,
    relayCadPeriodicity: nameOf(CadPeriodicity, profile.relayCadPeriodicity),
    relayDefaultChannelIndex: profile.relayDefaultChannelIndex,
    relaySecondChannelFreq: profile.relaySecondChannelFreq,
    relaySecondChannelDr: profile.relaySecondChannelDr,
    relaySecondChannelAckOffset: nameOf(
      SecondChAckOffset,
      profile.relaySecondChannelAckOffset,
    ),
    relayEdActivationMode: nameOf(
      RelayModeActivation,
      profile.relayEdActivationMode,
    ),
    relayEdSmartEnableLevel: profile.relayEdSmartEnableLevel,
    relayEdBackOff: profile.relayEdBackOff,
    relayEdUplinkLimitBucketSize: profile.relayEdUplinkLimitBucketSize,
    relayEdUplinkLimitReloadRate: profile.relayEdUplinkLimitReloadRate,
    relayJoinReqLimitReloadRate: profile.relayJoinReqLimitReloadRate,
    relayNotifyLimitReloadRate: profile.relayNotifyLimitReloadRate,
    relayGlobalUplinkLimitReloadRate: profile.relayGlobalUplinkLimitReloadRate,
    relayOverallLimitReloadRate: profile.relayOverallLimitReloadRate,
    relayJoinReqLimitBucketSize: profile.relayJoinReqLimitBucketSize,
    relayNotifyLimitBucketSize: profile.relayNotifyLimitBucketSize,
    relayGlobalUplinkLimitBucketSize: profile.relayGlobalUplinkLimitBucketSize,
    relayOverallLimitBucketSize: profile.relayOverallLimitBucketSize,
    allowRoaming: profile.allowRoaming,
    rx1Delay: profile.rx1Delay,
    appLayerParams: {
      ts003Version: nameOf(Ts003Version, app.ts003Version),
      ts003FPort: app.ts003FPort,
      ts004Version: nameOf(Ts004Version, app.ts004Version),
      ts004FPort: app.ts004FPort,
      ts005Version: nameOf(Ts005Version, app.ts005Version),
      ts005FPort: app.ts005FPort,
    },
    supportedUplinkDataRates: [...profile.supportedUplinkDataRates],
  };
}

/**
 * Writes contract fields onto a base message. For an update the base is the
 * stored profile, so upstream-only fields survive; for a create it is empty.
 */
export function toUpstreamProfile(
  fields: DeviceProfileInput,
  base: DeviceProfile,
): DeviceProfile {
  return {
    ...base,
    name: fields.name,
    description: fields.description,
    region: valueOf(Region, fields.region),
    regionConfigId: fields.regionConfigId,
    macVersion: valueOf(MacVersion, fields.macVersion),
    regParamsRevision: valueOf(RegParamsRevision, fields.regParamsRevision),
    adrAlgorithmId: fields.adrAlgorithmId,
    payloadCodecRuntime: valueOf(CodecRuntime, fields.payloadCodecRuntime),
    payloadCodecScript: fields.payloadCodecScript,
    flushQueueOnActivate: fields.flushQueueOnActivate,
    uplinkInterval: fields.uplinkInterval,
    deviceStatusReqInterval: fields.deviceStatusReqInterval,
    supportsOtaa: fields.supportsOtaa,
    supportsClassB: fields.supportsClassB,
    supportsClassC: fields.supportsClassC,
    classBTimeout: fields.classBTimeout,
    classBPingSlotPeriodicity: fields.classBPingSlotPeriodicity,
    classBPingSlotDr: fields.classBPingSlotDr,
    classBPingSlotFreq: fields.classBPingSlotFreq,
    classBDownlinkOnly: fields.classBDownlinkOnly,
    classCTimeout: fields.classCTimeout,
    abpRx1Delay: fields.abpRx1Delay,
    abpRx1DrOffset: fields.abpRx1DrOffset,
    abpRx2Dr: fields.abpRx2Dr,
    abpRx2Freq: fields.abpRx2Freq,
    tags: fields.tags,
    measurements: Object.fromEntries(
      Object.entries(fields.measurements).map(([key, measurement]) => [
        key,
        {
          name: measurement.name,
          kind: valueOf(MeasurementKind, measurement.kind),
        },
      ]),
    ),
    autoDetectMeasurements: fields.autoDetectMeasurements,
    isRelay: fields.isRelay,
    isRelayEd: fields.isRelayEd,
    relayEdRelayOnly: fields.relayEdRelayOnly,
    relayEnabled: fields.relayEnabled,
    relayCadPeriodicity: valueOf(CadPeriodicity, fields.relayCadPeriodicity),
    relayDefaultChannelIndex: fields.relayDefaultChannelIndex,
    relaySecondChannelFreq: fields.relaySecondChannelFreq,
    relaySecondChannelDr: fields.relaySecondChannelDr,
    relaySecondChannelAckOffset: valueOf(
      SecondChAckOffset,
      fields.relaySecondChannelAckOffset,
    ),
    relayEdActivationMode: valueOf(
      RelayModeActivation,
      fields.relayEdActivationMode,
    ),
    relayEdSmartEnableLevel: fields.relayEdSmartEnableLevel,
    relayEdBackOff: fields.relayEdBackOff,
    relayEdUplinkLimitBucketSize: fields.relayEdUplinkLimitBucketSize,
    relayEdUplinkLimitReloadRate: fields.relayEdUplinkLimitReloadRate,
    relayJoinReqLimitReloadRate: fields.relayJoinReqLimitReloadRate,
    relayNotifyLimitReloadRate: fields.relayNotifyLimitReloadRate,
    relayGlobalUplinkLimitReloadRate: fields.relayGlobalUplinkLimitReloadRate,
    relayOverallLimitReloadRate: fields.relayOverallLimitReloadRate,
    relayJoinReqLimitBucketSize: fields.relayJoinReqLimitBucketSize,
    relayNotifyLimitBucketSize: fields.relayNotifyLimitBucketSize,
    relayGlobalUplinkLimitBucketSize: fields.relayGlobalUplinkLimitBucketSize,
    relayOverallLimitBucketSize: fields.relayOverallLimitBucketSize,
    allowRoaming: fields.allowRoaming,
    rx1Delay: fields.rx1Delay,
    appLayerParams: {
      ts003Version: valueOf(Ts003Version, fields.appLayerParams.ts003Version),
      ts003FPort: fields.appLayerParams.ts003FPort,
      ts004Version: valueOf(Ts004Version, fields.appLayerParams.ts004Version),
      ts004FPort: fields.appLayerParams.ts004FPort,
      ts005Version: valueOf(Ts005Version, fields.appLayerParams.ts005Version),
      ts005FPort: fields.appLayerParams.ts005FPort,
    },
    supportedUplinkDataRates: fields.supportedUplinkDataRates,
  };
}

/** A new message at proto3 defaults, as any upstream client starts from. */
export const emptyProfile = (tenantId: string): DeviceProfile =>
  DeviceProfileMessage.fromPartial({ tenantId });

export function toDeviceProfileDetail(
  response: GetDeviceProfileResponse,
): DeviceProfileDetail {
  const profile = response.deviceProfile;
  if (!profile) throw upstreamShape();
  return deviceProfileDetail.parse({
    ...editableFields(profile),
    id: profile.id,
    tenantId: orNull(profile.tenantId),
    deviceId: orNull(profile.deviceId),
    firmwareVersion: profile.firmwareVersion,
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
  });
}

function toSummary(item: DeviceProfileListItem): DeviceProfileSummary {
  return {
    id: item.id,
    name: item.name,
    region: nameOf(Region, item.region),
    macVersion: nameOf(MacVersion, item.macVersion),
    regParamsRevision: nameOf(RegParamsRevision, item.regParamsRevision),
    supportsOtaa: item.supportsOtaa,
    supportsClassB: item.supportsClassB,
    supportsClassC: item.supportsClassC,
    vendorId: orNull(item.vendorId),
    vendorName: item.vendorName,
    deviceId: orNull(item.deviceId),
    deviceName: item.deviceName,
    firmwareVersion: item.firmwareVersion,
    createdAt: iso(item.createdAt),
    updatedAt: iso(item.updatedAt),
  };
}

export function toDeviceProfileList(
  response: ListDeviceProfilesResponse,
  query: { limit: number; offset: number },
): DeviceProfileList {
  return deviceProfileList.parse({
    items: response.result.map(toSummary),
    totalCount: response.totalCount,
    limit: query.limit,
    offset: query.offset,
  });
}

export function toVendorList(
  response: ListDeviceProfileVendorsResponse,
  query: { limit: number; offset: number },
): ProfileVendorList {
  return profileVendorList.parse({
    items: response.result.map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      vendorId: vendor.vendorId,
      ouis: vendor.ouis,
      metadata: vendor.metadata,
      createdAt: iso(vendor.createdAt),
      updatedAt: iso(vendor.updatedAt),
    })),
    totalCount: response.totalCount,
    limit: query.limit,
    offset: query.offset,
  });
}

export function toProfileDeviceList(
  response: ListDeviceProfileDevicesResponse,
  query: { limit: number; offset: number },
): ProfileDeviceList {
  return profileDeviceList.parse({
    items: response.result.map((device) => ({
      id: device.id,
      name: device.name,
      createdAt: iso(device.createdAt),
      updatedAt: iso(device.updatedAt),
    })),
    totalCount: response.totalCount,
    limit: query.limit,
    offset: query.offset,
  });
}

export function toRegionOptions(response: ListRegionsResponse): RegionOptions {
  return regionOptions.parse({
    items: response.regions.map((region) => ({
      id: region.id,
      region: nameOf(Region, region.region),
      description: region.description,
    })),
  });
}

export function toProfileVendor(
  response: GetDeviceProfileVendorResponse,
): ProfileVendor {
  const vendor = response.vendor;
  if (!vendor) throw upstreamShape();
  return profileVendor.parse({
    id: vendor.id,
    name: vendor.name,
    vendorId: vendor.vendorId,
    ouis: vendor.ouis,
    metadata: vendor.metadata,
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
  });
}

export function toProfileDeviceDetail(
  response: GetDeviceProfileDeviceResponse,
): ProfileDeviceDetail {
  const device = response.device;
  if (!device) throw upstreamShape();
  return profileDeviceDetail.parse({
    id: device.id,
    vendorId: device.vendorId,
    name: device.name,
    description: device.description,
    metadata: device.metadata,
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
  });
}

export function toRegionDetail(response: GetRegionResponse): RegionDetail {
  const channels = response.uplinkChannels.map((channel) => ({
    frequency: channel.frequency,
    dataRates: [...channel.dataRates].sort((a, b) => a - b),
  }));
  return regionDetail.parse({
    id: response.id,
    region: nameOf(Region, response.region),
    description: response.description,
    rx1Delay: response.rx1Delay,
    rx1DrOffset: response.rx1DrOffset,
    rx2Dr: response.rx2Dr,
    rx2Frequency: response.rx2Frequency,
    classBPingSlotDr: response.classBPingSlotDr,
    classBPingSlotFrequency: response.classBPingSlotFrequency,
    uplinkDataRates: [
      ...new Set(channels.flatMap((channel) => channel.dataRates)),
    ].sort((a, b) => a - b),
    uplinkChannels: channels,
  });
}
