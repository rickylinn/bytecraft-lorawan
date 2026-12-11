/**
 * Browser-safe Bytecraft API contracts shared by the web app and the BFF.
 * Never reference ChirpStack credentials or server-only modules here.
 */
import { z } from "zod";

export const uuid = z.uuid();

/** Header carrying the session-bound CSRF token on unsafe requests. */
export const CSRF_HEADER = "x-csrf-token";

export const errorCodes = [
  "VALIDATION_ERROR",
  "AUTH_REQUIRED",
  "INVALID_CREDENTIALS",
  "ACCESS_DENIED",
  "CSRF_REJECTED",
  "NOT_FOUND",
  "CONFLICT",
  "PRECONDITION_FAILED",
  "LIMIT_EXCEEDED",
  "REQUEST_CANCELLED",
  "UNSUPPORTED_CAPABILITY",
  "UPSTREAM_UNAVAILABLE",
  "UPSTREAM_TIMEOUT",
  "UPSTREAM_ERROR",
  "INTERNAL_ERROR",
] as const;
export type ErrorCode = (typeof errorCodes)[number];

export const errorBody = z.object({
  error: z.object({
    code: z.enum(errorCodes),
    message: z.string(),
    requestId: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
  }),
});
export type ErrorBody = z.infer<typeof errorBody>;

/** Upstream user identifiers are not always e-mail addresses (e.g. "admin"). */
export const loginRequest = z
  .object({
    email: z.string().trim().min(1).max(320),
    password: z.string().min(1).max(1024),
  })
  .strict();
export type LoginRequest = z.infer<typeof loginRequest>;

/**
 * ChirpStack v4.20.2 accepts 8 to 128 bytes (validate_password_strength);
 * checking here gives a field error instead of an upstream round trip.
 */
function utf8Length(value: string) {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export const newPassword = z
  .string()
  .min(1, "Enter a password.")
  .refine((value) => utf8Length(value) >= 8, {
    message: "Use at least 8 characters.",
  })
  .refine((value) => utf8Length(value) <= 128, {
    message: "Use at most 128 bytes.",
  });

export const passwordChangeRequest = z
  .object({
    currentPassword: z.string().min(1).max(1024),
    newPassword,
  })
  .strict()
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ["newPassword"],
    message: "Choose a password different from the current one.",
  });
export type PasswordChangeRequest = z.infer<typeof passwordChangeRequest>;

export const tenantMembership = z.object({
  tenantId: uuid,
  isAdmin: z.boolean(),
  isDeviceAdmin: z.boolean(),
  isGatewayAdmin: z.boolean(),
});
export type TenantMembership = z.infer<typeof tenantMembership>;

export const meResponse = z.object({
  user: z.object({
    id: uuid,
    email: z.string(),
    isAdmin: z.boolean(),
  }),
  tenants: z.array(tenantMembership),
  applications: z.array(
    z.object({ applicationId: uuid, isReadOnly: z.boolean() }),
  ),
  deviceProfiles: z.array(z.object({ deviceProfileId: uuid })),
  session: z.object({
    csrfToken: z.string(),
    idleExpiresAt: z.iso.datetime(),
    absoluteExpiresAt: z.iso.datetime(),
  }),
});
export type MeResponse = z.infer<typeof meResponse>;

export const authSettings = z.object({
  openIdConnect: z.object({ enabled: z.boolean() }),
  oauth2: z.object({ enabled: z.boolean() }),
});
export type AuthSettings = z.infer<typeof authSettings>;

/** Paging for upstream lists that have no search filter. */
export const pageQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })
  .strict();
export type PageQuery = z.infer<typeof pageQuery>;

export const listQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    search: z.string().trim().max(100).default(""),
  })
  .strict();
export type ListQuery = z.infer<typeof listQuery>;

export const tenantSummary = z.object({
  id: uuid,
  name: z.string(),
  canHaveGateways: z.boolean(),
  privateGatewaysUp: z.boolean(),
  privateGatewaysDown: z.boolean(),
  maxGatewayCount: z.number().int(),
  maxDeviceCount: z.number().int(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type TenantSummary = z.infer<typeof tenantSummary>;

export const tenantDetail = tenantSummary.extend({
  description: z.string(),
  tags: z.record(z.string(), z.string()),
  devAddrPrefixes: z.array(z.string()),
});
export type TenantDetail = z.infer<typeof tenantDetail>;

export const tenantList = z.object({
  items: z.array(tenantSummary),
  totalCount: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type TenantList = z.infer<typeof tenantList>;

/** List envelope shared by every paged endpoint. */
export const page = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    totalCount: z.number().int(),
    limit: z.number().int(),
    offset: z.number().int(),
  });

export const createdResponse = z.object({ id: uuid });
export type CreatedResponse = z.infer<typeof createdResponse>;

// ChirpStack stores counts as signed 32-bit integers; 0 means unlimited.
const count = z.number().int().min(0).max(2_147_483_647);
const name = z.string().trim().min(1, "Enter a name.").max(100);
const note = z.string().max(2000);

export const tags = z
  .record(z.string().trim().min(1).max(100), z.string().max(255))
  .refine((value) => Object.keys(value).length <= 50, "At most 50 tags.");

/** DevAddr prefix as ChirpStack parses it: 8 hex digits and a length. */
export const devAddrPrefix = z
  .string()
  .trim()
  .regex(
    /^[0-9a-fA-F]{8}\/([0-9]|[12][0-9]|3[0-2])$/,
    "Use 8 hex digits and a length, for example 01000000/8.",
  )
  .transform((value) => value.toLowerCase());

export const tenantInput = z
  .object({
    name,
    description: z.string().max(2000),
    canHaveGateways: z.boolean(),
    privateGatewaysUp: z.boolean(),
    privateGatewaysDown: z.boolean(),
    maxGatewayCount: count,
    maxDeviceCount: count,
    tags,
    devAddrPrefixes: z.array(devAddrPrefix).max(50),
  })
  .strict();
export type TenantInput = z.infer<typeof tenantInput>;

const nonEmpty = (value: object) => Object.keys(value).length > 0;

export const tenantPatch = tenantInput
  .partial()
  .strict()
  .refine(nonEmpty, "Change at least one field.");
export type TenantPatch = z.infer<typeof tenantPatch>;

// --- Global users (UserService) -------------------------------------------

/** ChirpStack identities may be plain usernames such as the built-in "admin". */
export const userLogin = z
  .string()
  .trim()
  .min(1, "Enter an email address.")
  .max(320)
  .regex(/^\S+$/, "Remove spaces.");

export const userSummary = z.object({
  id: uuid,
  email: z.string(),
  isAdmin: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type UserSummary = z.infer<typeof userSummary>;
export const userList = page(userSummary);
export type UserList = z.infer<typeof userList>;

export const userDetail = userSummary.extend({ note: z.string() });
export type UserDetail = z.infer<typeof userDetail>;

export const userCreate = z
  .object({
    email: z.email("Enter a valid email address.").max(320),
    password: newPassword,
    note,
    isAdmin: z.boolean(),
    isActive: z.boolean(),
  })
  .strict();
export type UserCreate = z.infer<typeof userCreate>;

export const userPatch = z
  .object({
    email: userLogin,
    note,
    isAdmin: z.boolean(),
    isActive: z.boolean(),
  })
  .partial()
  .strict()
  .refine(nonEmpty, "Change at least one field.");
export type UserPatch = z.infer<typeof userPatch>;

export const passwordReset = z.object({ password: newPassword }).strict();
export type PasswordReset = z.infer<typeof passwordReset>;

// --- Tenant memberships (TenantService users) ------------------------------

export const tenantUserSummary = z.object({
  userId: uuid,
  email: z.string(),
  isAdmin: z.boolean(),
  isDeviceAdmin: z.boolean(),
  isGatewayAdmin: z.boolean(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type TenantUserSummary = z.infer<typeof tenantUserSummary>;
export const tenantUserList = page(tenantUserSummary);
export type TenantUserList = z.infer<typeof tenantUserList>;

const applicationLink = z.object({
  applicationId: uuid,
  isReadOnly: z.boolean(),
});
const deviceProfileLink = z.object({ deviceProfileId: uuid });

/**
 * ChirpStack v4.20.2 GetTenantUser returns the application links of every
 * member of the tenant without saying whose they are, so a member's own
 * application links cannot be read and are not part of this contract
 * (ADR 042). Device profile links are filtered correctly upstream.
 */
export const tenantUserDetail = tenantUserSummary.extend({
  deviceProfiles: z.array(deviceProfileLink),
});
export type TenantUserDetail = z.infer<typeof tenantUserDetail>;

const distinct =
  <T>(key: (item: T) => string) =>
  (items: T[]) =>
    new Set(items.map(key)).size === items.length;
const applicationLinks = z
  .array(applicationLink)
  .max(100)
  .refine(
    distinct((link: { applicationId: string }) => link.applicationId),
    "Link each application once.",
  );
const deviceProfileLinks = z
  .array(deviceProfileLink)
  .max(100)
  .refine(
    distinct((link: { deviceProfileId: string }) => link.deviceProfileId),
    "Link each device profile once.",
  );
const permissions = {
  isAdmin: z.boolean(),
  isDeviceAdmin: z.boolean(),
  isGatewayAdmin: z.boolean(),
  applications: applicationLinks,
  deviceProfiles: deviceProfileLinks,
};

/** Adds an existing ChirpStack user, found by email, to the tenant. */
export const tenantUserAdd = z
  .object({ email: userLogin, ...permissions })
  .strict();
export type TenantUserAdd = z.infer<typeof tenantUserAdd>;

/**
 * ChirpStack v4.20.2 UpdateTenantUser always deletes and re-creates the
 * member's application assignments, and no RPC available to an administrator
 * reports a member's current ones (ADR 042). Every update therefore states
 * the complete new assignment list and must confirm the replacement with
 * `replaceApplications: true`; the API refuses (428) otherwise.
 */
export const tenantUserPatch = z
  .object({
    isAdmin: permissions.isAdmin.optional(),
    isDeviceAdmin: permissions.isDeviceAdmin.optional(),
    isGatewayAdmin: permissions.isGatewayAdmin.optional(),
    deviceProfiles: deviceProfileLinks.optional(),
    applications: applicationLinks.optional(),
    replaceApplications: z.boolean().optional(),
  })
  .strict();
export type TenantUserPatch = z.infer<typeof tenantUserPatch>;

// --- API keys (InternalService) --------------------------------------------

export const apiKeySummary = z.object({
  id: uuid,
  name: z.string(),
  isReadOnly: z.boolean(),
});
export type ApiKeySummary = z.infer<typeof apiKeySummary>;
export const apiKeyList = page(apiKeySummary);
export type ApiKeyList = z.infer<typeof apiKeyList>;

export const apiKeyCreate = z
  .object({ name, isReadOnly: z.boolean() })
  .strict();
export type ApiKeyCreate = z.infer<typeof apiKeyCreate>;

/** The token is returned exactly once; ChirpStack cannot show it again. */
export const apiKeyCreated = z.object({ id: uuid, token: z.string() });
export type ApiKeyCreated = z.infer<typeof apiKeyCreated>;

// --- Selection options for membership links -------------------------------

export const resourceOption = z.object({ id: uuid, name: z.string() });
export type ResourceOption = z.infer<typeof resourceOption>;
export const resourceOptionList = page(resourceOption);
export type ResourceOptionList = z.infer<typeof resourceOptionList>;

// --- Gateways (GatewayService, M4) -----------------------------------------

/** Gateway ID (EUI-64) as ChirpStack parses it: 16 hex digits, lower case. */
export const gatewayId = z
  .string()
  .trim()
  .regex(
    /^[0-9a-fA-F]{16}$/,
    "Use 16 hexadecimal digits, for example 0016c001f1500812.",
  )
  .transform((value) => value.toLowerCase());

/**
 * ChirpStack stores "no location" as 0, 0, 0; Bytecraft reports that as
 * null instead of a point in the Gulf of Guinea (ADR 044).
 */
export const gatewayLocation = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    altitude: z.number().min(-1000).max(100_000),
  })
  .strict();
export type GatewayLocation = z.infer<typeof gatewayLocation>;

/** ChirpStack's own state: online within twice the stats interval. */
export const gatewayState = z.enum(["neverSeen", "online", "offline"]);
export type GatewayState = z.infer<typeof gatewayState>;

export const gatewaySummary = z.object({
  gatewayId: z.string(),
  name: z.string(),
  description: z.string(),
  state: gatewayState,
  lastSeenAt: z.iso.datetime().nullable(),
  location: gatewayLocation.nullable(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type GatewaySummary = z.infer<typeof gatewaySummary>;
export const gatewayList = page(gatewaySummary);
export type GatewayList = z.infer<typeof gatewayList>;

export const gatewayListQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    search: z.string().trim().max(100).default(""),
    orderBy: z.enum(["name", "gatewayId", "lastSeenAt"]).default("name"),
    desc: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  })
  .strict();
export type GatewayListQuery = z.input<typeof gatewayListQuery>;

export const gatewayDetail = gatewaySummary.extend({
  tenantId: uuid,
  tags: z.record(z.string(), z.string()),
  /** Reported by the gateway (bridge); read-only. */
  metadata: z.record(z.string(), z.string()),
  statsInterval: z.number().int(),
  downlinkPriority: z.number().int(),
  /** Whether this deployment issues gateway client certificates (ADR 046). */
  certificates: z.boolean(),
});
export type GatewayDetail = z.infer<typeof gatewayDetail>;

const gatewayFields = {
  name,
  description: z.string().max(2000, "Use at most 2000 characters."),
  location: gatewayLocation.nullable(),
  tags,
  // Seconds between gateway status reports; ChirpStack's UI default is 30.
  statsInterval: z.number().int().min(1).max(86_400),
  // Lower is preferred when several gateways can send a downlink.
  downlinkPriority: z.number().int().min(1).max(32_767),
};

export const gatewayCreate = z.object({ gatewayId, ...gatewayFields }).strict();
export type GatewayCreate = z.input<typeof gatewayCreate>;

export const gatewayPatch = z
  .object(gatewayFields)
  .partial()
  .strict()
  .refine(nonEmpty, "Change at least one field.");
export type GatewayPatch = z.infer<typeof gatewayPatch>;

export const gatewayCreated = z.object({ gatewayId: z.string() });

/** One ChirpStack metric: timestamps with one series per dataset. */
export const metric = z.object({
  name: z.string(),
  kind: z.enum(["counter", "absolute", "gauge"]),
  timestamps: z.array(z.iso.datetime()),
  datasets: z.array(z.object({ label: z.string(), data: z.array(z.number()) })),
});
export type Metric = z.infer<typeof metric>;

/** Bounded presets matching ChirpStack's aggregations (ADR 045). */
export const gatewayMetricsQuery = z
  .object({ range: z.enum(["24h", "31d", "1y"]).default("24h") })
  .strict();
export type GatewayMetricsRange = z.infer<typeof gatewayMetricsQuery>["range"];

export const gatewayMetrics = z.object({
  range: z.enum(["24h", "31d", "1y"]),
  aggregation: z.enum(["hour", "day", "month"]),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  rxPackets: metric,
  txPackets: metric,
  rxPacketsPerFrequency: metric,
  txPacketsPerFrequency: metric,
  rxPacketsPerDataRate: metric,
  txPacketsPerDataRate: metric,
  txPacketsPerStatus: metric,
});
export type GatewayMetrics = z.infer<typeof gatewayMetrics>;

/** The last hour, per minute: the only resolution ChirpStack stores. */
export const gatewayDutyCycle = z.object({
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  maxLoadPercentage: metric,
  windowPercentage: metric,
});
export type GatewayDutyCycle = z.infer<typeof gatewayDutyCycle>;

/** Returned once; Bytecraft never stores, logs or caches it (ADR 046). */
export const gatewayCertificate = z.object({
  tlsCert: z.string(),
  tlsKey: z.string(),
  caCert: z.string(),
  expiresAt: z.iso.datetime().nullable(),
});
export type GatewayCertificate = z.infer<typeof gatewayCertificate>;

// --- Device profiles (DeviceProfileService, M5) -----------------------------
// Field names, enums and ranges follow the pinned v4.20.2 `api/device_profile.proto`
// and the bounds of ChirpStack's own form. Enum values use the proto names.

export const regions = [
  "EU868",
  "US915",
  "CN779",
  "EU433",
  "AU915",
  "CN470",
  "AS923",
  "AS923_2",
  "AS923_3",
  "AS923_4",
  "KR920",
  "IN865",
  "RU864",
  "ISM2400",
] as const;
export const macVersions = [
  "LORAWAN_1_0_0",
  "LORAWAN_1_0_1",
  "LORAWAN_1_0_2",
  "LORAWAN_1_0_3",
  "LORAWAN_1_0_4",
  "LORAWAN_1_1_0",
] as const;
export const regParamsRevisions = [
  "A",
  "B",
  "RP002_1_0_0",
  "RP002_1_0_1",
  "RP002_1_0_2",
  "RP002_1_0_3",
  "RP002_1_0_4",
  "RP002_1_0_5",
] as const;
export const codecRuntimes = ["NONE", "CAYENNE_LPP", "JS"] as const;
export const measurementKinds = [
  "UNKNOWN",
  "COUNTER",
  "ABSOLUTE",
  "GAUGE",
  "STRING",
] as const;
export const cadPeriodicities = [
  "SEC_1",
  "MS_500",
  "MS_250",
  "MS_100",
  "MS_50",
  "MS_20",
] as const;
export const secondChAckOffsets = [
  "KHZ_0",
  "KHZ_200",
  "KHZ_400",
  "KHZ_800",
  "KHZ_1600",
  "KHZ_3200",
] as const;
export const relayModeActivations = [
  "DISABLE_RELAY_MODE",
  "ENABLE_RELAY_MODE",
  "DYNAMIC",
  "END_DEVICE_CONTROLLED",
] as const;
export const ts003Versions = [
  "TS003_NOT_IMPLEMENTED",
  "TS003_V100",
  "TS003_v200",
] as const;
export const ts004Versions = [
  "TS004_NOT_IMPLEMENTED",
  "TS004_V100",
  "TS004_V200",
] as const;
export const ts005Versions = [
  "TS005_NOT_IMPLEMENTED",
  "TS005_V100",
  "TS005_V200",
] as const;

const uint32 = z.number().int().min(0).max(4_294_967_295);
const ranged = (max: number) => z.number().int().min(0).max(max);
/** Codec scripts travel in the JSON body; bounded below the route limit. */
export const CODEC_SCRIPT_MAX = 256 * 1024;

const measurementKey = z.string().trim().min(1).max(100);
export const measurements = z
  .record(
    measurementKey,
    z.object({
      name: z.string().max(100),
      kind: z.enum(measurementKinds),
    }),
  )
  .refine(
    (value) => Object.keys(value).length <= 100,
    "At most 100 measurements.",
  );

export const appLayerParams = z
  .object({
    ts003Version: z.enum(ts003Versions),
    ts003FPort: ranged(255),
    ts004Version: z.enum(ts004Versions),
    ts004FPort: ranged(255),
    ts005Version: z.enum(ts005Versions),
    ts005FPort: ranged(255),
  })
  .strict();

/** Every field a client may set. Vendor-catalog links are upstream-only. */
export const deviceProfileFields = {
  name,
  description: z.string().max(2000, "Use at most 2000 characters."),
  region: z.enum(regions),
  regionConfigId: z.string().max(100),
  macVersion: z.enum(macVersions),
  regParamsRevision: z.enum(regParamsRevisions),
  adrAlgorithmId: z.string().trim().min(1, "Select an ADR algorithm.").max(100),
  payloadCodecRuntime: z.enum(codecRuntimes),
  payloadCodecScript: z
    .string()
    .max(CODEC_SCRIPT_MAX, "The codec script is larger than 256 KiB."),
  flushQueueOnActivate: z.boolean(),
  uplinkInterval: uint32,
  deviceStatusReqInterval: uint32,
  supportsOtaa: z.boolean(),
  supportsClassB: z.boolean(),
  supportsClassC: z.boolean(),
  classBTimeout: uint32,
  classBPingSlotPeriodicity: ranged(7),
  classBPingSlotDr: ranged(15),
  classBPingSlotFreq: uint32,
  classBDownlinkOnly: z.boolean(),
  classCTimeout: uint32,
  abpRx1Delay: ranged(15),
  abpRx1DrOffset: ranged(15),
  abpRx2Dr: ranged(15),
  abpRx2Freq: uint32,
  tags,
  measurements,
  autoDetectMeasurements: z.boolean(),
  isRelay: z.boolean(),
  isRelayEd: z.boolean(),
  relayEdRelayOnly: z.boolean(),
  relayEnabled: z.boolean(),
  relayCadPeriodicity: z.enum(cadPeriodicities),
  relayDefaultChannelIndex: ranged(1),
  relaySecondChannelFreq: uint32,
  relaySecondChannelDr: ranged(15),
  relaySecondChannelAckOffset: z.enum(secondChAckOffsets),
  relayEdActivationMode: z.enum(relayModeActivations),
  relayEdSmartEnableLevel: ranged(3),
  relayEdBackOff: ranged(63),
  relayEdUplinkLimitBucketSize: ranged(3),
  relayEdUplinkLimitReloadRate: ranged(63),
  relayJoinReqLimitReloadRate: ranged(127),
  relayNotifyLimitReloadRate: ranged(127),
  relayGlobalUplinkLimitReloadRate: ranged(127),
  relayOverallLimitReloadRate: ranged(127),
  relayJoinReqLimitBucketSize: ranged(3),
  relayNotifyLimitBucketSize: ranged(3),
  relayGlobalUplinkLimitBucketSize: ranged(3),
  relayOverallLimitBucketSize: ranged(3),
  allowRoaming: z.boolean(),
  // 0 uses the region's default (ChirpStack validates 0–15).
  rx1Delay: ranged(15),
  appLayerParams,
  supportedUplinkDataRates: z
    .array(ranged(15))
    .max(16)
    .refine((list) => new Set(list).size === list.length, "Data rates repeat."),
};

export const deviceProfileInput = z.object(deviceProfileFields).strict();
export type DeviceProfileInput = z.infer<typeof deviceProfileInput>;

export const deviceProfilePatch = z
  .object(deviceProfileFields)
  .partial()
  .strict()
  .refine(nonEmpty, "Change at least one field.");
export type DeviceProfilePatch = z.infer<typeof deviceProfilePatch>;

export const deviceProfileDetail = deviceProfileInput.extend({
  id: uuid,
  /** null for a global device profile. */
  tenantId: uuid.nullable(),
  /** Vendor catalog link and firmware (read-only, set by import). */
  deviceId: uuid.nullable(),
  firmwareVersion: z.string(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type DeviceProfileDetail = z.infer<typeof deviceProfileDetail>;

export const deviceProfileSummary = z.object({
  id: uuid,
  name: z.string(),
  region: z.enum(regions),
  macVersion: z.enum(macVersions),
  regParamsRevision: z.enum(regParamsRevisions),
  supportsOtaa: z.boolean(),
  supportsClassB: z.boolean(),
  supportsClassC: z.boolean(),
  vendorId: uuid.nullable(),
  vendorName: z.string(),
  deviceId: uuid.nullable(),
  deviceName: z.string(),
  firmwareVersion: z.string(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type DeviceProfileSummary = z.infer<typeof deviceProfileSummary>;
export const deviceProfileList = page(deviceProfileSummary);
export type DeviceProfileList = z.infer<typeof deviceProfileList>;

export const vendorProfileQuery = z
  .object({
    vendorId: z.coerce.number().int().min(0).max(4_294_967_295),
    vendorProfileId: z.coerce.number().int().min(0).max(4_294_967_295),
  })
  .strict();

export const globalProfileQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    search: z.string().trim().max(100).default(""),
    /** Profiles of one vendor-catalog device. */
    deviceId: uuid.optional(),
  })
  .strict();

/** Copy a global profile into a tenant so it can be edited (ADR 050). */
export const deviceProfileCopy = z
  .object({ globalProfileId: uuid, name: name.optional() })
  .strict();
export type DeviceProfileCopy = z.infer<typeof deviceProfileCopy>;

export const profileVendor = z.object({
  id: uuid,
  name: z.string(),
  vendorId: z.number().int(),
  ouis: z.array(z.string()),
  metadata: z.record(z.string(), z.string()),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export const profileVendorList = page(profileVendor);
export type ProfileVendorList = z.infer<typeof profileVendorList>;

export const profileDevice = z.object({
  id: uuid,
  name: z.string(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export const profileDeviceList = page(profileDevice);
export const profileDeviceDetail = profileDevice.extend({
  vendorId: uuid,
  description: z.string(),
  metadata: z.record(z.string(), z.string()),
});
export type ProfileDeviceDetail = z.infer<typeof profileDeviceDetail>;
export type ProfileVendor = z.infer<typeof profileVendor>;
export type ProfileDeviceList = z.infer<typeof profileDeviceList>;

export const regionOption = z.object({
  id: z.string(),
  region: z.enum(regions),
  description: z.string(),
});
export const regionOptions = z.object({ items: z.array(regionOption) });
export const regionConfigId = z
  .string()
  .regex(/^[a-z0-9_-]{1,100}$/, "Use a configured region ID.");

/** Defaults and channels of one region configuration, as ChirpStack runs it. */
export const regionDetail = regionOption.extend({
  rx1Delay: z.number().int(),
  rx1DrOffset: z.number().int(),
  rx2Dr: z.number().int(),
  rx2Frequency: z.number().int(),
  classBPingSlotDr: z.number().int(),
  classBPingSlotFrequency: z.number().int(),
  /** Data rates any enabled uplink channel uses, ascending. */
  uplinkDataRates: z.array(z.number().int()),
  uplinkChannels: z.array(
    z.object({
      frequency: z.number().int(),
      dataRates: z.array(z.number().int()),
    }),
  ),
});
export type RegionDetail = z.infer<typeof regionDetail>;
export type RegionOptions = z.infer<typeof regionOptions>;

export const adrAlgorithms = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type AdrAlgorithms = z.infer<typeof adrAlgorithms>;

// --- Applications and integrations (ApplicationService, M6) -----------------
// Fields follow the pinned v4.20.2 `api/application.proto`. Integration
// credentials are write-only (ADR 055): reads report whether each is set.

const applicationFields = {
  name,
  description: z.string().max(2000, "Use at most 2000 characters."),
  tags,
};
export const applicationInput = z.object(applicationFields).strict();
export type ApplicationInput = z.infer<typeof applicationInput>;
export const applicationPatch = z
  .object(applicationFields)
  .partial()
  .strict()
  .refine(nonEmpty, "Change at least one field.");
export type ApplicationPatch = z.infer<typeof applicationPatch>;
export const applicationCreated = z.object({ id: uuid });

export const applicationSummary = z.object({
  id: uuid,
  name: z.string(),
  description: z.string(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type ApplicationSummary = z.infer<typeof applicationSummary>;
export const applicationList = z.object({
  items: z.array(applicationSummary),
  totalCount: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type ApplicationList = z.infer<typeof applicationList>;

export const applicationDetail = applicationSummary.extend({
  tenantId: uuid,
  tags: z.record(z.string(), z.string()),
  /** Measurement keys of the device profiles its devices use. */
  measurementKeys: z.array(z.string()),
});
export type ApplicationDetail = z.infer<typeof applicationDetail>;

/** Device profiles and device tag keys in use by an application's devices. */
export const applicationUsage = z.object({
  deviceProfiles: z.array(z.object({ id: uuid, name: z.string() })),
  deviceTags: z.array(
    z.object({ key: z.string(), values: z.array(z.string()) }),
  ),
});
export type ApplicationUsage = z.infer<typeof applicationUsage>;

/** URL names of the per-application integrations ChirpStack v4.20.2 offers. */
export const integrationKinds = [
  "http",
  "influxdb",
  "thingsboard",
  "mydevices",
  "gcp-pub-sub",
  "aws-sns",
  "azure-service-bus",
  "pilot-things",
  "ifttt",
  "blynk",
] as const;
export const integrationKind = z.enum(integrationKinds);
export type IntegrationKind = z.infer<typeof integrationKind>;

export const integrationList = z.object({
  /** Kinds configured for this application. */
  configured: z.array(integrationKind),
  /** The server-wide MQTT integration ChirpStack always lists. */
  mqtt: z.object({
    /** Whether this deployment issues MQTT client certificates (ADR 056). */
    certificates: z.boolean(),
  }),
});
export type IntegrationList = z.infer<typeof integrationList>;

export const payloadEncoding = z.enum(["JSON", "PROTOBUF"]);
const webUrl = z
  .string()
  .trim()
  .max(2000, "Use at most 2000 characters.")
  .pipe(
    z.url({
      protocol: /^https?$/,
      message: "Enter an http(s) URL.",
    }),
  )
  // Credentials belong in the credential fields, never in a URL.
  .refine(
    (value) => !/^[a-z]+:\/\/[^/?#]*@/i.test(value),
    "Remove the user name or password from the URL.",
  );
const text = (max = 255) => z.string().trim().max(max);
const required = (label: string, max = 255) =>
  z.string().trim().min(1, `Enter ${label}.`).max(max);
/** A write-only credential; never returned by Bytecraft. */
const secret = (label: string, max = 4096) =>
  z.string().min(1, `Enter ${label}.`).max(max);
/** An optional credential: "" removes it. */
const optionalSecret = z.string().max(4096);

export const httpHeaderName = z
  .string()
  .trim()
  .regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/, "Use a valid header name.");
const headerValue = z
  .string()
  .max(4096)
  .refine((value) => !/[\r\n\0]/.test(value), "Use a single-line value.");

export const influxDbVersions = [
  "INFLUXDB_1",
  "INFLUXDB_2",
  "INFLUXDB_3",
] as const;
export const influxDbPrecisions = ["NS", "U", "MS", "S", "M", "H"] as const;

/**
 * Per kind: `config` holds fields Bytecraft returns; `secrets` holds
 * write-only credentials. HTTP header values are all treated as secrets.
 */
export const integrationConfig = {
  http: z
    .object({
      encoding: payloadEncoding,
      eventEndpointUrl: z
        .string()
        .trim()
        .max(2000)
        .refine(
          (value) =>
            value.split(",").every((url) => webUrl.safeParse(url).success),
          "Enter HTTP or HTTPS endpoint URLs separated by commas, without credentials.",
        ),
    })
    .strict(),
  influxdb: z
    .object({
      version: z.enum(influxDbVersions),
      endpoint: webUrl,
      db: text(),
      username: text(),
      retentionPolicyName: text(),
      precision: z.enum(influxDbPrecisions),
      organization: text(),
      bucket: text(),
    })
    .strict(),
  thingsboard: z.object({ server: webUrl }).strict(),
  mydevices: z.object({ endpoint: webUrl }).strict(),
  "gcp-pub-sub": z
    .object({
      encoding: payloadEncoding,
      projectId: required("a GCP project ID"),
      topicName: required("a Pub/Sub topic name"),
    })
    .strict(),
  "aws-sns": z
    .object({
      encoding: payloadEncoding,
      region: required("an AWS region", 64),
      topicArn: required("an SNS topic ARN", 512),
    })
    .strict(),
  "azure-service-bus": z
    .object({
      encoding: payloadEncoding,
      publishName: required("a topic or queue name"),
    })
    .strict(),
  "pilot-things": z.object({ server: webUrl }).strict(),
  ifttt: z
    .object({
      arbitraryJson: z.boolean(),
      // Only A-Z, a-z and 0-9 (proto comment); empty means no prefix.
      eventPrefix: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9]{0,64}$/, "Use only A-Z, a-z and 0-9."),
      // Up to 2 decoded-payload keys (proto comment).
      uplinkValues: z.array(z.string().trim().max(255)).max(2),
    })
    .strict(),
  blynk: z.object({}).strict(),
} satisfies Record<IntegrationKind, z.ZodType>;

const gcpCredentials = secret(
  "the service-account credentials file",
  16_384,
).refine((value) => {
  try {
    const parsed: unknown = JSON.parse(value);
    return (
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    );
  } catch {
    return false;
  }
}, "Paste the service-account JSON file.");

/** Write-only credentials per kind. Required ones must be set on create. */
export const integrationSecrets = {
  http: z
    .object({
      headers: z
        .record(httpHeaderName, headerValue.nullable())
        .refine(
          (value) => Object.keys(value).length <= 32,
          "At most 32 headers.",
        ),
    })
    .strict(),
  influxdb: z
    .object({ password: optionalSecret, token: optionalSecret })
    .partial()
    .strict(),
  thingsboard: z.object({}).strict(),
  mydevices: z.object({}).strict(),
  "gcp-pub-sub": z.object({ credentialsFile: gcpCredentials }).strict(),
  "aws-sns": z
    .object({
      accessKeyId: secret("an access key ID", 256),
      secretAccessKey: secret("a secret access key", 256),
    })
    .strict(),
  "azure-service-bus": z
    .object({ connectionString: secret("a connection string", 2048) })
    .strict(),
  "pilot-things": z
    .object({ token: secret("an authentication token") })
    .strict(),
  ifttt: z.object({ key: secret("a webhook key", 256) }).strict(),
  blynk: z.object({ token: secret("an API token", 256) }).strict(),
} satisfies Record<IntegrationKind, z.ZodType>;

export type IntegrationConfig<K extends IntegrationKind> = z.infer<
  (typeof integrationConfig)[K]
>;

/** Create body: full config and every required secret. */
export function integrationCreate<K extends IntegrationKind>(kind: K) {
  return z
    .object({
      config: integrationConfig[kind],
      secrets: integrationSecrets[kind],
    })
    .strict();
}

/**
 * PATCH body: any config fields; secrets sent replace stored ones, omitted
 * ones are kept. HTTP `headers`, when sent, is the complete header set and a
 * `null` value keeps that header's stored value.
 */
export function integrationPatch<K extends IntegrationKind>(kind: K) {
  const config = integrationConfig[kind] as unknown as z.ZodObject;
  const secrets = integrationSecrets[kind] as unknown as z.ZodObject;
  return z
    .object({
      config: config.partial().strict().optional(),
      secrets: secrets.partial().strict().optional(),
    })
    .strict()
    .refine(
      (value) =>
        Object.keys(value.config ?? {}).length +
          Object.keys(value.secrets ?? {}).length >
        0,
      "Change at least one field.",
    );
}

/** What Bytecraft returns: config plus which credentials are set. */
export const integrationDetail = z.object({
  kind: integrationKind,
  config: z.record(z.string(), z.unknown()),
  /** Credential name (or HTTP header name) → whether a value is stored. */
  secrets: z.record(z.string(), z.boolean()),
});
export type IntegrationDetail = z.infer<typeof integrationDetail>;

export const mqttCertificate = gatewayCertificate;
export type MqttCertificate = GatewayCertificate;

// ChirpStack DeviceService v4.20.2. Device variables are write-only.
function hexId(length: number, label: string) {
  return z
    .string()
    .trim()
    .regex(
      new RegExp(`^[a-fA-F0-9]{${length}}$`),
      `Enter ${length} hexadecimal digits for ${label}.`,
    )
    .toLowerCase();
}

export const devEui = hexId(16, "the EUI");
export const devAddr = hexId(8, "the device address");
const deviceKey = hexId(32, "the key");
const variableName = z.string().trim().min(1).max(100);
const variables = z
  .record(variableName, z.string().max(4096))
  .refine((value) => Object.keys(value).length <= 50, "At most 50 variables.");

const deviceFields = {
  name,
  description: note,
  deviceProfileId: uuid,
  joinEui: z.union([z.literal(""), devEui]),
  skipFcntCheck: z.boolean(),
  isDisabled: z.boolean(),
  tags,
};

export const deviceInput = z
  .object({
    ...deviceFields,
    devEui,
    variables,
    confirm: z.literal(true).optional(),
  })
  .strict();
export type DeviceInput = z.infer<typeof deviceInput>;

export const devicePatch = z
  .object({
    ...deviceFields,
    applicationId: uuid,
    confirm: z.literal(true),
    setVariables: variables,
    removeVariables: z.array(variableName).max(50),
  })
  .partial()
  .strict()
  .refine(
    (patch) => Object.keys(patch).some((key) => key !== "confirm"),
    "Change at least one field.",
  );
export type DevicePatch = z.infer<typeof devicePatch>;

export const deviceListQuery = listQuery
  .extend({
    deviceProfileId: uuid.optional(),
    tagKey: z.string().trim().max(100).default(""),
    tagValue: z.string().max(255).default(""),
    orderBy: z
      .enum(["name", "devEui", "lastSeenAt", "profile"])
      .default("name"),
    desc: z.enum(["true", "false"]).default("false"),
  })
  .strict();
export type DeviceListQuery = z.input<typeof deviceListQuery>;

export const deviceSummary = z.object({
  devEui,
  name: z.string(),
  description: z.string(),
  deviceProfileId: uuid,
  deviceProfileName: z.string(),
  tags: z.record(z.string(), z.string()),
  lastSeenAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export const deviceList = page(deviceSummary);
export type DeviceList = z.infer<typeof deviceList>;

export const deviceDetail = z.object({
  ...deviceFields,
  name: z.string(),
  description: z.string(),
  tags: z.record(z.string(), z.string()),
  devEui,
  applicationId: uuid,
  variableNames: z.array(z.string()),
  supportsOtaa: z.boolean(),
  macVersion: z.string(),
  deviceProfileName: z.string(),
  lastSeenAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type DeviceDetail = z.infer<typeof deviceDetail>;
export const deviceCreated = z.object({ devEui });

export const deviceConfirmation = z
  .object({ confirm: z.literal(true) })
  .strict();
export const deviceBulkInput = deviceConfirmation.extend({
  devEuis: z
    .array(devEui)
    .min(1)
    .max(10)
    .refine(
      distinct((eui: string) => eui),
      "Select each device once.",
    ),
  isDisabled: z.boolean(),
});
export const deviceBulkResult = z.object({
  items: z.array(
    z.object({
      devEui,
      error: z.enum(errorCodes).nullable(),
    }),
  ),
});
export type DeviceBulkResult = z.infer<typeof deviceBulkResult>;

export const deviceKeysInput = deviceConfirmation.extend({
  nwkKey: deviceKey,
  appKey: deviceKey.optional(),
  genAppKey: deviceKey.optional(),
});
export const deviceKeysPatch = deviceConfirmation
  .extend({
    nwkKey: deviceKey.optional(),
    appKey: deviceKey.optional(),
    genAppKey: deviceKey.optional(),
  })
  .refine(
    (value) => Boolean(value.nwkKey || value.appKey || value.genAppKey),
    "Enter at least one key.",
  );
export const deviceKeysState = z.object({ configured: z.boolean() });
export const deviceKeysReveal = z.object({
  nwkKey: deviceKey,
  appKey: deviceKey,
  genAppKey: deviceKey,
});

const activationCounters = {
  fCntUp: uint32,
  nFCntDown: uint32,
  aFCntDown: uint32,
};

const activationKeys = {
  appSKey: deviceKey,
  nwkSEncKey: deviceKey,
  sNwkSIntKey: deviceKey,
  fNwkSIntKey: deviceKey,
};

export const deviceActivationInput = deviceConfirmation.extend({
  devAddr,
  ...activationCounters,
  ...activationKeys,
});
export const deviceActivationState = z.object({
  activation: z
    .object({
      devAddr,
      ...activationCounters,
      externalJoinServer: z.boolean(),
    })
    .nullable(),
});
export const deviceActivationReveal = z.object({
  ...activationKeys,
  appSKey: deviceKey.nullable(),
});
export const randomDevAddr = z.object({ devAddr });
export type DeviceActivationState = z.infer<typeof deviceActivationState>;

const downlinkPayload = z.discriminatedUnion("format", [
  z
    .object({
      format: z.literal("hex"),
      value: z
        .string()
        .trim()
        .max(510)
        .regex(/^(?:[a-fA-F0-9]{2})*$/, "Use pairs of hexadecimal digits."),
    })
    .strict(),
  z
    .object({
      format: z.literal("base64"),
      value: z
        .string()
        .trim()
        .max(340)
        .regex(
          /^(?:[a-zA-Z0-9+/]{4})*(?:[a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/,
          "Enter padded Base64.",
        ),
    })
    .strict(),
  z
    .object({
      format: z.literal("json"),
      value: z.record(z.string(), z.json()),
    })
    .strict(),
]);

export const deviceEnqueue = deviceConfirmation
  .extend({
    fPort: z.number().int().min(1).max(255),
    confirmed: z.boolean(),
    expiresAt: z.iso.datetime().nullable(),
    encryptedFrameCounter: uint32.nullable(),
    payload: downlinkPayload,
  })
  .refine(
    (input) =>
      input.payload.format !== "json" || input.encryptedFrameCounter === null,
    {
      path: ["encryptedFrameCounter"],
      message: "Use bytes for an already encrypted payload.",
    },
  );
export const deviceNextDownlinkCounter = z.object({ fCntDown: uint32 });
export const deviceEnqueued = z.object({
  id: uuid,
  status: z.literal("queued"),
});
export const deviceQueue = z.object({
  totalCount: z.number().int(),
  items: z.array(
    z.object({
      id: uuid,
      fPort: z.number().int(),
      data: z.string(),
      confirmed: z.boolean(),
      isEncrypted: z.boolean(),
      status: z.enum(["queued", "pending"]),
      fCntDown: z.number().int(),
      expiresAt: z.iso.datetime().nullable(),
    }),
  ),
});
export type DeviceQueue = z.infer<typeof deviceQueue>;

// --- Monitoring, live streams and search (M8) --------------------------------
// Pinned v4.20.2 InternalService summaries, GlobalSearch, DeviceService
// GetMetrics/GetLinkMetrics and the three LogItem server streams.

/** Upstream counts; per-tenant counts include every application (ADR 063). */
export const networkSummary = z.object({
  scope: z.enum(["server", "tenant"]),
  devices: z.object({
    active: z.number().int().nonnegative(),
    inactive: z.number().int().nonnegative(),
    neverSeen: z.number().int().nonnegative(),
    /** Seen devices by last data rate, ascending. */
    dataRates: z.array(
      z.object({
        dataRate: z.number().int().nonnegative(),
        count: z.number().int().nonnegative(),
      }),
    ),
  }),
  gateways: z.object({
    online: z.number().int().nonnegative(),
    offline: z.number().int().nonnegative(),
    neverSeen: z.number().int().nonnegative(),
  }),
});
export type NetworkSummary = z.infer<typeof networkSummary>;

/** Same bounded presets as gateway metrics (ADR 045). */
export const deviceMetricsQuery = gatewayMetricsQuery;

export const deviceMetrics = z.object({
  range: z.enum(["24h", "31d", "1y"]),
  aggregation: z.enum(["hour", "day", "month"]),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  /** Numeric measurements declared by the device profile, by key. */
  measurements: z.array(metric.extend({ key: z.string() })),
  /** STRING measurements: the last value ChirpStack recorded. */
  states: z.array(
    z.object({ key: z.string(), name: z.string(), value: z.string() }),
  ),
});
export type DeviceMetrics = z.infer<typeof deviceMetrics>;

export const deviceLinkMetrics = z.object({
  range: z.enum(["24h", "31d", "1y"]),
  aggregation: z.enum(["hour", "day", "month"]),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  rxPackets: metric,
  gwRssi: metric,
  gwSnr: metric,
  rxPacketsPerFrequency: metric,
  rxPacketsPerDataRate: metric,
  errors: metric,
});
export type DeviceLinkMetrics = z.infer<typeof deviceLinkMetrics>;

export const SEARCH_LIMIT = 20;
export const searchQuery = z
  .object({
    q: z.string().trim().min(1, "Enter a search term.").max(100),
    limit: z.coerce.number().int().min(1).max(SEARCH_LIMIT).default(10),
  })
  .strict();

export const searchResult = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("tenant"),
    score: z.number(),
    tenantId: z.string(),
    tenantName: z.string(),
  }),
  z.object({
    kind: z.literal("application"),
    score: z.number(),
    tenantId: z.string(),
    tenantName: z.string(),
    applicationId: z.string(),
    applicationName: z.string(),
  }),
  z.object({
    kind: z.literal("device"),
    score: z.number(),
    tenantId: z.string(),
    tenantName: z.string(),
    applicationId: z.string(),
    applicationName: z.string(),
    devEui: z.string(),
    deviceName: z.string(),
  }),
  z.object({
    kind: z.literal("gateway"),
    score: z.number(),
    tenantId: z.string(),
    tenantName: z.string(),
    gatewayId: z.string(),
    gatewayName: z.string(),
  }),
]);
export type SearchResult = z.infer<typeof searchResult>;
export const searchResponse = z.object({ items: z.array(searchResult) });

/** Global administrators only (IsAdmin upstream). */
export const serverVersion = z.object({ version: z.string() });

/** Limits of the live stream bridge (ADR 064). */
export const STREAM_LIMITS = {
  perSession: 4,
  perProcess: 100,
  maxDurationMs: 10 * 60_000,
  heartbeatMs: 15_000,
  recheckMs: 30_000,
  maxItemBytes: 64 * 1024,
  clientBuffer: 200,
} as const;

export const streamKinds = [
  "gateway-frames",
  "device-frames",
  "device-events",
] as const;
export type StreamKind = (typeof streamKinds)[number];

/** One `item` event: an upstream LogItem with its body parsed when JSON. */
export const logItem = z.object({
  id: z.string(),
  time: z.iso.datetime().nullable(),
  description: z.string(),
  properties: z.record(z.string(), z.string()),
  /** Parsed JSON body, or null with `truncated` when over the item limit. */
  body: z.unknown(),
  truncated: z.boolean(),
});
export type LogItem = z.infer<typeof logItem>;

/** The final `end` event; the connection closes after it. */
export const streamEndReasons = [
  "expired",
  "permission-lost",
  "signed-out",
  "upstream-closed",
  "upstream-unavailable",
  "server-shutdown",
] as const;
export const streamEnd = z.object({ reason: z.enum(streamEndReasons) });
export type StreamEndReason = (typeof streamEndReasons)[number];

// ---------------------------------------------------------------------------
// M9: multicast groups, relays, relay gateways and FUOTA deployments.
// Field names and ranges follow the pinned v4.20.2 protos and ChirpStack's
// own forms. Every mutation that changes targets or can lead to a downlink
// carries an explicit confirmation.

export const confirmation = deviceConfirmation;
export const multicastGroupTypes = ["CLASS_B", "CLASS_C"] as const;
export const multicastSchedulingTypes = ["DELAY", "GPS_TIME"] as const;
const multicastKey = hexId(32, "the key");
const multicastSettings = {
  name,
  region: z.enum(regions),
  mcAddr: devAddr,
  fCnt: uint32,
  groupType: z.enum(multicastGroupTypes),
  dr: z.number().int().min(0).max(15),
  frequency: uint32,
  classBPingSlotPeriodicity: z.number().int().min(0).max(7),
  classCSchedulingType: z.enum(multicastSchedulingTypes),
};
export const multicastGroupInput = z
  .object({
    ...multicastSettings,
    mcNwkSKey: multicastKey,
    mcAppSKey: multicastKey,
  })
  .strict();
export type MulticastGroupInput = z.input<typeof multicastGroupInput>;
/** Keys are replaced only when sent. */
export const multicastGroupPatch = z
  .object({
    ...multicastSettings,
    mcNwkSKey: multicastKey,
    mcAppSKey: multicastKey,
  })
  .partial()
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Change at least one field.",
  );
export const multicastGroupSummary = z.object({
  id: uuid,
  name: z.string(),
  region: z.string(),
  groupType: z.string(),
});
export const multicastGroupList = page(multicastGroupSummary);
export const multicastGroupDetail = z.object({
  id: uuid,
  applicationId: uuid,
  name: z.string(),
  region: z.string(),
  mcAddr: z.string(),
  fCnt: z.number().int(),
  groupType: z.string(),
  dr: z.number().int(),
  frequency: z.number().int(),
  classBPingSlotPeriodicity: z.number().int(),
  classCSchedulingType: z.string(),
});
export type MulticastGroupDetail = z.infer<typeof multicastGroupDetail>;
export const multicastKeysReveal = z.object({
  mcNwkSKey: multicastKey,
  mcAppSKey: multicastKey,
});
export const multicastDeviceInput = confirmation.extend({ devEui }).strict();
export const multicastGatewayInput = confirmation
  .extend({ gatewayId })
  .strict();
export const memberDevice = z.object({
  devEui: z.string(),
  name: z.string(),
  lastSeenAt: z.iso.datetime().nullable(),
});
export const memberDeviceList = page(memberDevice);
export const memberGateway = z.object({
  gatewayId: z.string(),
  name: z.string(),
  state: gatewayState,
});
export const memberGatewayList = page(memberGateway);
const bytePayload = z.discriminatedUnion("format", [
  z
    .object({
      format: z.literal("hex"),
      value: z
        .string()
        .trim()
        .min(2, "Enter at least one byte.")
        .max(510)
        .regex(/^(?:[a-fA-F0-9]{2})*$/, "Use pairs of hexadecimal digits."),
    })
    .strict(),
  z
    .object({
      format: z.literal("base64"),
      value: z
        .string()
        .trim()
        .min(4, "Enter at least one byte.")
        .max(340)
        .regex(
          /^(?:[a-zA-Z0-9+/]{4})*(?:[a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/,
          "Enter padded Base64.",
        ),
    })
    .strict(),
]);
export const multicastEnqueue = confirmation
  .extend({
    fPort: z.number().int().min(1).max(255),
    expiresAt: z.iso.datetime().nullable(),
    payload: bytePayload,
  })
  .strict();
export const multicastEnqueued = z.object({
  fCnt: z.number().int(),
  status: z.literal("queued"),
});
export const multicastQueue = z.object({
  items: z.array(
    z.object({
      fCnt: z.number().int(),
      fPort: z.number().int(),
      data: z.string(),
      expiresAt: z.iso.datetime().nullable(),
    }),
  ),
});

export const relaySummary = z.object({ devEui: z.string(), name: z.string() });
export const relayList = page(relaySummary);
export const relayDevice = z.object({
  devEui: z.string(),
  name: z.string(),
  createdAt: z.iso.datetime().nullable(),
});
export const relayDeviceList = page(relayDevice);
export const relayDeviceInput = confirmation.extend({ devEui }).strict();

/** Relay (mesh) gateway identifiers are 4 bytes. */
export const relayId = hexId(8, "the relay ID");
export const relayGatewaySummary = z.object({
  relayId: z.string(),
  name: z.string(),
  description: z.string(),
  state: gatewayState,
  lastSeenAt: z.iso.datetime().nullable(),
  regionConfigId: z.string(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export const relayGatewayList = page(relayGatewaySummary);
export const relayGatewayDetail = z.object({
  tenantId: uuid,
  relayId: z.string(),
  name: z.string(),
  description: z.string(),
  statsInterval: z.number().int(),
  regionConfigId: z.string(),
  /** From ChirpStack's list; null when it cannot be read. */
  state: gatewayState.nullable(),
  lastSeenAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type RelayGatewayDetail = z.infer<typeof relayGatewayDetail>;
export const relayGatewayPatch = z
  .object({
    name,
    description: note,
    statsInterval: z.number().int().min(1).max(86_400),
    regionConfigId,
  })
  .partial()
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Change at least one field.",
  );

/**
 * Largest firmware image Bytecraft forwards (ADR 069): below the 4 MiB gRPC
 * message limit on both sides, which also carries the image back on read.
 */
export const FUOTA_MAX_PAYLOAD_BYTES = 4 * 1024 * 1024 - 64 * 1024;
/** At most this many devices or gateways per membership change. */
export const FUOTA_MEMBER_BATCH = 100;
export const fragmentationStatusRequests = [
  "NO_REQUEST",
  "AFTER_FRAGMENT_ENQUEUE",
  "AFTER_SESSION_TIMEOUT",
] as const;
const fuotaSettings = {
  name,
  multicastGroupType: z.enum(multicastGroupTypes),
  multicastClassCSchedulingType: z.enum(multicastSchedulingTypes),
  multicastDr: z.number().int().min(0).max(15),
  multicastClassBPingSlotPeriodicity: z.number().int().min(0).max(7),
  multicastFrequency: uint32,
  multicastTimeout: z.number().int().min(0).max(15),
  calculateMulticastTimeout: z.boolean(),
  unicastMaxRetryCount: z.number().int().min(0).max(5),
  fragmentationFragmentSize: z.number().int().min(0).max(255),
  calculateFragmentationFragmentSize: z.boolean(),
  fragmentationRedundancyPercentage: z.number().int().min(0).max(100),
  requestFragmentationSessionStatus: z.enum(fragmentationStatusRequests),
  onCompleteSetDeviceTags: tags,
};
/** Base64 length of the largest accepted image. */
const FIRMWARE_BASE64_MAX = Math.ceil(FUOTA_MAX_PAYLOAD_BYTES / 3) * 4;
// A flat character class: a grouped, repeated pattern overflows the regular
// expression stack on multi-megabyte input.
const firmware = z
  .string()
  .trim()
  .min(4, "Choose a firmware file.")
  .max(
    FIRMWARE_BASE64_MAX,
    `Firmware can be at most ${FUOTA_MAX_PAYLOAD_BYTES} bytes.`,
  )
  .refine(
    (value) => value.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(value),
    "Firmware must be padded Base64.",
  )
  .refine(
    (value) =>
      (value.length / 4) * 3 -
        (value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0) <=
      FUOTA_MAX_PAYLOAD_BYTES,
    `Firmware can be at most ${FUOTA_MAX_PAYLOAD_BYTES} bytes.`,
  );
export const fuotaInput = z
  .object({ ...fuotaSettings, deviceProfileId: uuid, payload: firmware })
  .strict();
export type FuotaInput = z.input<typeof fuotaInput>;
export const fuotaPatch = z
  .object({ ...fuotaSettings, deviceProfileId: uuid, payload: firmware })
  .partial()
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Change at least one field.",
  );
export const fuotaSummary = z.object({
  id: uuid,
  name: z.string(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  startedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
});
export const fuotaList = page(fuotaSummary);
export type FuotaSummary = z.infer<typeof fuotaSummary>;
export const fuotaDetail = z.object({
  ...fuotaSummary.shape,
  applicationId: uuid,
  deviceProfileId: uuid,
  multicastGroupType: z.string(),
  multicastClassCSchedulingType: z.string(),
  multicastDr: z.number().int(),
  multicastClassBPingSlotPeriodicity: z.number().int(),
  multicastFrequency: z.number().int(),
  multicastTimeout: z.number().int(),
  calculateMulticastTimeout: z.boolean(),
  unicastMaxRetryCount: z.number().int(),
  fragmentationFragmentSize: z.number().int(),
  calculateFragmentationFragmentSize: z.boolean(),
  fragmentationRedundancyPercentage: z.number().int(),
  requestFragmentationSessionStatus: z.string(),
  onCompleteSetDeviceTags: z.record(z.string(), z.string()),
  /** The image itself is never returned; only its size and digest. */
  payloadBytes: z.number().int(),
  payloadSha256: z.string(),
});
export type FuotaDetail = z.infer<typeof fuotaDetail>;
export const fuotaDevicesInput = confirmation
  .extend({
    devEuis: z
      .array(devEui)
      .min(1)
      .max(FUOTA_MEMBER_BATCH)
      .refine(
        distinct((eui: string) => eui),
        "Select each device once.",
      ),
  })
  .strict();
export const fuotaGatewaysInput = confirmation
  .extend({
    gatewayIds: z
      .array(gatewayId)
      .min(1)
      .max(FUOTA_MEMBER_BATCH)
      .refine(
        distinct((id: string) => id),
        "Select each gateway once.",
      ),
  })
  .strict();
export const fuotaDevice = z.object({
  devEui: z.string(),
  createdAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  mcGroupSetupCompletedAt: z.iso.datetime().nullable(),
  mcSessionCompletedAt: z.iso.datetime().nullable(),
  fragSessionSetupCompletedAt: z.iso.datetime().nullable(),
  fragStatusCompletedAt: z.iso.datetime().nullable(),
  errorMessage: z.string(),
});
export const fuotaDeviceList = page(fuotaDevice);
export const fuotaGateway = z.object({
  gatewayId: z.string(),
  createdAt: z.iso.datetime().nullable(),
});
export const fuotaGatewayList = page(fuotaGateway);
export const fuotaJob = z.object({
  job: z.string(),
  createdAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  maxRetryCount: z.number().int(),
  attemptCount: z.number().int(),
  schedulerRunAfter: z.iso.datetime().nullable(),
  warningMessage: z.string(),
  errorMessage: z.string(),
});
export const fuotaJobs = z.object({ items: z.array(fuotaJob) });
