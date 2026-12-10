// Helpers shared by route modules. Every upstream call runs as the signed-in
// user (ADR 017); these only shape requests and errors.
import type {
  FastifyReply,
  FastifyRequest,
  preHandlerAsyncHookHandler,
} from "fastify";
import { ChirpStackError } from "@bytecraft/chirpstack-client";
import type {
  ChirpStackUser,
  RequestOptions,
} from "@bytecraft/chirpstack-client";
import { AppError } from "../http/errors.ts";

export type AsUser = <T>(
  request: FastifyRequest,
  reply: FastifyReply,
  call: (user: ChirpStackUser, options: RequestOptions) => Promise<T>,
) => Promise<T>;

export type RouteContext = {
  requireSession: preHandlerAsyncHookHandler;
  asUser: AsUser;
};

/** Maps specific upstream outcomes to clearer, still generic, messages. */
export async function explain<T>(
  operation: Promise<T>,
  messages: Partial<Record<number, string>>,
): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof ChirpStackError) {
      const message = messages[error.statusCode];
      if (message)
        throw new AppError(error.statusCode, error.code as never, message);
    }
    throw error;
  }
}

/** Walks an upstream list (bounded) looking for one item. */
export async function findInPages<T>(
  load: (page: { limit: number; offset: number }) => Promise<{
    totalCount: number;
    result: T[];
  }>,
  match: (item: T) => boolean,
): Promise<T | undefined> {
  for (let offset = 0; offset < 10_000; offset += 100) {
    const page = await load({ limit: 100, offset });
    const found = page.result.find(match);
    if (found) return found;
    if (offset + page.result.length >= page.totalCount || !page.result.length) {
      return undefined;
    }
  }
  return undefined;
}

/** Patch fields that were actually sent, ready to merge over a fresh Get. */
export function changes<T extends object>(
  patch: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as { [K in keyof T]?: Exclude<T[K], undefined> };
}

export const notFound = (what: string) =>
  new AppError(404, "NOT_FOUND", `The ${what} was not found.`);

export const conflict = (message: string) =>
  new AppError(409, "CONFLICT", message);
