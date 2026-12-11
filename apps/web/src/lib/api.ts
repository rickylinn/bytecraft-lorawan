import { CSRF_HEADER, errorBody } from "@bytecraft/shared";
import type { ZodType } from "zod";

/** "OFFLINE" is client-only: the API itself could not be reached. */
export type ApiErrorCode =
  | NonNullable<ReturnType<typeof errorBody.safeParse>["data"]>["error"]["code"]
  | "OFFLINE";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly requestId?: string,
    readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// The CSRF token is held in memory only; it is re-read from /auth/me.
let csrfToken: string | undefined;
export function setCsrfToken(token: string | undefined) {
  csrfToken = token;
}

type Options<T> = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  schema?: ZodType<T>;
  signal?: AbortSignal;
};

export async function api<T = void>(
  path: string,
  { method = "GET", body, schema, signal }: Options<T> = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET" && csrfToken) headers[CSRF_HEADER] = csrfToken;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      ...(body !== undefined && { body: JSON.stringify(body) }),
      ...(signal && { signal }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "OFFLINE", "ByteCraft could not be reached.");
  }
  if (!response.ok) {
    const parsed = errorBody.safeParse(await response.json().catch(() => null));
    if (parsed.success) {
      const { code, message, requestId, fieldErrors } = parsed.data.error;
      throw new ApiError(
        response.status,
        code,
        message,
        requestId,
        fieldErrors,
      );
    }
    throw new ApiError(
      response.status,
      response.status === 502 || response.status === 504
        ? "UPSTREAM_UNAVAILABLE"
        : "INTERNAL_ERROR",
      "The request could not be completed.",
    );
  }
  if (response.status === 204 || !schema) return undefined as T;
  return schema.parse(await response.json());
}

export const isApiError = (error: unknown, status?: number) =>
  error instanceof ApiError &&
  (status === undefined || error.status === status);
