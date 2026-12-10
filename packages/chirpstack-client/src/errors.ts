import { status } from "@grpc/grpc-js";
import type { ServiceError } from "@grpc/grpc-js";

const errors: Partial<Record<status, readonly [number, string, string]>> = {
  [status.CANCELLED]: [
    499,
    "REQUEST_CANCELLED",
    "The operation was cancelled.",
  ],
  [status.INVALID_ARGUMENT]: [
    400,
    "VALIDATION_ERROR",
    "The request is invalid.",
  ],
  [status.OUT_OF_RANGE]: [
    400,
    "VALIDATION_ERROR",
    "The request is out of range.",
  ],
  [status.UNAUTHENTICATED]: [
    401,
    "AUTH_REQUIRED",
    "ChirpStack authentication is required.",
  ],
  [status.PERMISSION_DENIED]: [
    403,
    "ACCESS_DENIED",
    "ChirpStack denied access.",
  ],
  [status.NOT_FOUND]: [404, "NOT_FOUND", "The resource was not found."],
  [status.ALREADY_EXISTS]: [409, "CONFLICT", "The resource already exists."],
  [status.ABORTED]: [409, "CONFLICT", "The upstream operation was aborted."],
  [status.FAILED_PRECONDITION]: [
    409,
    "PRECONDITION_FAILED",
    "An upstream prerequisite was not met.",
  ],
  [status.RESOURCE_EXHAUSTED]: [
    429,
    "LIMIT_EXCEEDED",
    "An upstream limit was exceeded.",
  ],
  [status.UNIMPLEMENTED]: [
    501,
    "UNSUPPORTED_CAPABILITY",
    "ChirpStack does not support this operation.",
  ],
  [status.UNAVAILABLE]: [
    503,
    "UPSTREAM_UNAVAILABLE",
    "ChirpStack is unavailable.",
  ],
  [status.DEADLINE_EXCEEDED]: [
    504,
    "UPSTREAM_TIMEOUT",
    "ChirpStack did not respond in time.",
  ],
};

export class ChirpStackError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(readonly grpcStatus: status) {
    const [statusCode, code, message] = errors[grpcStatus] ?? [
      502,
      "UPSTREAM_ERROR",
      "ChirpStack could not complete the operation.",
    ];
    super(message);
    this.name = "ChirpStackError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Version-dependent: ChirpStack v4.20.2 answers a *valid* user that lacks
 * permission with UNAUTHENTICATED and an empty message (auth/validator.rs),
 * while malformed, forged or expired credentials are rejected by the
 * interceptor with UNAUTHENTICATED and a non-empty reason (auth/mod.rs).
 * https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/api/auth/validator.rs#L67
 * The upstream message text itself is never retained.
 */
export function fromServiceError(
  error: Pick<ServiceError, "code" | "details">,
  authenticated: boolean,
): ChirpStackError {
  if (
    authenticated &&
    error.code === status.UNAUTHENTICATED &&
    error.details === ""
  ) {
    return new ChirpStackError(status.PERMISSION_DENIED);
  }
  return new ChirpStackError(error.code);
}
