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

export const passwordChangeRequest = z
  .object({
    currentPassword: z.string().min(1).max(1024),
    newPassword: z.string().min(1).max(1024),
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
});
export type TenantDetail = z.infer<typeof tenantDetail>;

export const tenantList = z.object({
  items: z.array(tenantSummary),
  totalCount: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type TenantList = z.infer<typeof tenantList>;
