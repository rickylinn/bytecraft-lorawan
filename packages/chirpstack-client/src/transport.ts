import { setTimeout as delay } from "node:timers/promises";
import { Channel, credentials, Metadata, status } from "@grpc/grpc-js";
import type {
  CallOptions,
  ChannelCredentials,
  ClientOptions,
  ClientUnaryCall,
  ServiceError,
} from "@grpc/grpc-js";
import { ChirpStackError, fromServiceError } from "./errors.js";

export type ConnectionOptions = {
  endpoint: string;
  security: { tls: true; ca?: Buffer } | { tls: false };
  timeoutMs: number;
};

export type RequestOptions = { signal?: AbortSignal };

type Unary<Request, Response> = (
  request: Request,
  metadata: Metadata,
  options: Partial<CallOptions>,
  callback: (error: ServiceError | null, response?: Response) => void,
) => ClientUnaryCall;

type Policy = "read" | "once";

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
  ): Promise<Response> {
    const deadline = Date.now() + this.config.timeoutMs;
    try {
      return await this.attempt(call, request, deadline, options.signal, token);
    } catch (error) {
      if (!(error instanceof ChirpStackError)) throw error;
      if (policy === "once") throw error;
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
      return this.attempt(call, request, deadline, options.signal, token);
    }
  }

  private attempt<Request, Response>(
    call: Unary<Request, Response>,
    request: Request,
    deadline: number,
    signal?: AbortSignal,
    token?: string,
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
          if (error) reject(fromServiceError(error, token !== undefined));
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
