import { setTimeout as delay } from "node:timers/promises";
import { Channel, credentials, Metadata, status } from "@grpc/grpc-js";
import type {
  CallOptions,
  ChannelCredentials,
  ClientOptions,
  ClientReadableStream,
  ClientUnaryCall,
  ServiceError,
} from "@grpc/grpc-js";
import { ChirpStackError } from "./errors.js";
import { upstreamStatus } from "./compat/v4_20_2.js";
import type { AuthContext, UniqueOperation } from "./compat/v4_20_2.js";

export type ConnectionOptions = {
  endpoint: string;
  security: { tls: true; ca?: Buffer } | { tls: false };
  /** Deadline for reads and login. */
  timeoutMs: number;
  /** Deadline for single-attempt writes; defaults to 10 000 ms. */
  writeTimeoutMs?: number;
};

export type RequestOptions = { signal?: AbortSignal };

export type Unary<Request, Response> = (
  request: Request,
  metadata: Metadata,
  options: Partial<CallOptions>,
  callback: (error: ServiceError | null, response?: Response) => void,
) => ClientUnaryCall;

export type ServerStreaming<Request, Item> = (
  request: Request,
  metadata: Metadata,
  options: Partial<CallOptions>,
) => ClientReadableStream<Item>;

/**
 * read: idempotent, read deadline, one retry on UNAVAILABLE.
 * login: read deadline, never retried.
 * write: write deadline, never retried (the outcome may be unknown).
 */
export type Policy = "read" | "login" | "write";

export const DEFAULT_WRITE_TIMEOUT_MS = 10_000;

export class Transport {
  readonly channel: Channel;
  private readonly channelCredentials: ChannelCredentials;

  constructor(private readonly config: ConnectionOptions) {
    this.channelCredentials = config.security.tls
      ? credentials.createSsl(config.security.ca)
      : credentials.createInsecure();
    this.channel = new Channel(config.endpoint, this.channelCredentials, {
      "grpc.enable_retries": 0,
      "grpc.max_receive_message_length": 4 * 1024 * 1024,
    });
  }

  client<T>(
    Client: new (
      address: string,
      creds: ChannelCredentials,
      options?: Partial<ClientOptions>,
    ) => T,
  ): T {
    return new Client(this.config.endpoint, this.channelCredentials, {
      channelOverride: this.channel,
    });
  }

  async unary<Request, Response>(
    call: Unary<Request, Response>,
    request: Request,
    policy: Policy,
    options: RequestOptions,
    token?: string,
    auth: Exclude<AuthContext, "anonymous"> = "resource",
    operation?: UniqueOperation,
  ): Promise<Response> {
    const budget =
      policy === "write"
        ? (this.config.writeTimeoutMs ?? DEFAULT_WRITE_TIMEOUT_MS)
        : this.config.timeoutMs;
    const deadline = Date.now() + budget;
    const context: AuthContext = token === undefined ? "anonymous" : auth;
    const attempt = () =>
      this.attempt(
        call,
        request,
        deadline,
        context,
        options.signal,
        token,
        operation,
      );
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof ChirpStackError)) throw error;
      if (policy !== "read") throw error;
      const retryDelay = 50;
      if (
        error.grpcStatus !== status.UNAVAILABLE ||
        Date.now() + retryDelay >= deadline
      )
        throw error;
      try {
        await delay(retryDelay, undefined, { signal: options.signal });
      } catch {
        throw new ChirpStackError(status.CANCELLED);
      }
      return attempt();
    }
  }

  /**
   * A server stream as the given user, without a deadline: the caller bounds
   * its lifetime with the signal (ADR 064). Never retried. Ends quietly when
   * the signal aborts; upstream failures surface as ChirpStackError.
   */
  async *serverStream<Request, Item>(
    call: ServerStreaming<Request, Item>,
    request: Request,
    signal: AbortSignal,
    token: string,
  ): AsyncGenerator<Item, void, undefined> {
    if (signal.aborted) return;
    const metadata = new Metadata();
    metadata.set("authorization", `Bearer ${token}`);
    let active: ClientReadableStream<Item>;
    try {
      active = call(request, metadata, {});
    } catch {
      throw new ChirpStackError(status.UNAVAILABLE);
    }
    const cancel = () => active.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      for await (const item of active) {
        if (signal.aborted) return;
        yield item as Item;
      }
    } catch (error) {
      if (signal.aborted) return;
      throw new ChirpStackError(
        upstreamStatus(error as ServiceError, "resource"),
      );
    } finally {
      signal.removeEventListener("abort", cancel);
      active.cancel();
    }
  }

  private attempt<Request, Response>(
    call: Unary<Request, Response>,
    request: Request,
    deadline: number,
    auth: AuthContext,
    signal?: AbortSignal,
    token?: string,
    operation?: UniqueOperation,
  ): Promise<Response> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new ChirpStackError(status.CANCELLED));
        return;
      }
      const metadata = new Metadata();
      if (token) metadata.set("authorization", `Bearer ${token}`);
      let active: ClientUnaryCall | undefined;
      const cancel = () => {
        reject(new ChirpStackError(status.CANCELLED));
        active?.cancel();
      };
      signal?.addEventListener("abort", cancel, { once: true });
      try {
        active = call(request, metadata, { deadline }, (error, response) => {
          signal?.removeEventListener("abort", cancel);
          if (error)
            reject(new ChirpStackError(upstreamStatus(error, auth, operation)));
          else if (response === undefined)
            reject(new ChirpStackError(status.DATA_LOSS));
          else resolve(response);
        });
        if (signal?.aborted) active.cancel();
      } catch {
        signal?.removeEventListener("abort", cancel);
        reject(new ChirpStackError(status.UNAVAILABLE));
      }
    });
  }
}
