import { status } from "@grpc/grpc-js";
import type { ServiceError } from "@grpc/grpc-js";

/** The only upstream release whose authentication signalling is verified. */
export const VERIFIED_UPSTREAM_VERSION = "4.20.2";

/**
 * How the caller authenticated the RPC:
 * - "anonymous": no user credential was sent.
 * - "session": the call only proves that the credential and its user are
 *   still valid (Profile uses ValidateActiveUser upstream).
 * - "resource": the call is authorized against a tenant or resource.
 */
export type AuthContext = "anonymous" | "session" | "resource";

const uniqueConstraints = {
  createIntegration: "application_integration_pkey",
  createDevice: "device_pkey",
  createDeviceKeys: "device_keys_pkey",
} as const;

export type UniqueOperation = keyof typeof uniqueConstraints;

/**
 * ChirpStack v4.20.2 signals both credential failures and permission denials
 * with UNAUTHENTICATED:
 * - the auth interceptor rejects missing "Bearer" prefixes, bad signatures,
 *   expired tokens and malformed subjects with a non-empty reason
 *   (chirpstack/src/api/auth/mod.rs);
 * - a validator that matches no row (insufficient permission, foreign or
 *   missing resource, inactive user) returns an empty message
 *   (chirpstack/src/api/auth/validator.rs#L67).
 * https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/api/auth/validator.rs#L67
 *
 * Only the empty-message case on an authorized resource call becomes a
 * denial. Every other UNAUTHENTICATED stays an authentication failure, so a
 * different upstream behaviour can only make ByteCraft end a session or deny
 * access, never grant it. The upstream message text is never retained.
 */
export function upstreamStatus(
  error: Pick<ServiceError, "code" | "details">,
  auth: AuthContext,
  operation?: UniqueOperation,
): status {
  if (
    auth === "resource" &&
    error.code === status.UNAUTHENTICATED &&
    error.details === ""
  ) {
    return status.PERMISSION_DENIED;
  }
  // The pinned PostgreSQL schema enforces these primary keys atomically.
  // Diesel reports a unique violation as INTERNAL after authorization.
  if (
    operation !== undefined &&
    error.code === status.INTERNAL &&
    error.details ===
      `duplicate key value violates unique constraint "${uniqueConstraints[operation]}"`
  ) {
    return status.ALREADY_EXISTS;
  }
  return error.code;
}
