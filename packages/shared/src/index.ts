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
