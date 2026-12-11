import type { ErrorCode } from "@bytecraft/shared";

/** A ByteCraft-originated failure with a safe, user-facing message. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const authRequired = () =>
  new AppError(401, "AUTH_REQUIRED", "Sign in to continue.");
