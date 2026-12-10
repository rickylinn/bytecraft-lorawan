import { status } from "@grpc/grpc-js";
import { ChirpStackError } from "../errors.js";
import { InternalServiceClient } from "../generated/api/internal.js";
export type { LoginRequest } from "../generated/api/internal.js";
import type { LoginRequest } from "../generated/api/internal.js";
import type { RequestOptions, Transport } from "../transport.js";

export class InternalService {
  private readonly client: InternalServiceClient;

  constructor(private readonly transport: Transport) {
    this.client = transport.client(InternalServiceClient);
  }

  async login(input: LoginRequest, options: RequestOptions): Promise<string> {
    const result = await this.transport.unary(
      this.client.login.bind(this.client),
      input,
      "login",
      options,
    );
    if (!result.jwt) throw new ChirpStackError(status.DATA_LOSS);
    return result.jwt;
  }

  profile(token: string, options: RequestOptions) {
    return this.transport.unary(
      this.client.profile.bind(this.client),
      {},
      "read",
      options,
      token,
      "session",
    );
  }

  version(token: string, options: RequestOptions) {
    return this.transport.unary(
      this.client.getVersion.bind(this.client),
      {},
      "read",
      options,
      token,
    );
  }

  settings(options: RequestOptions) {
    return this.transport.unary(
      this.client.settings.bind(this.client),
      {},
      "read",
      options,
    );
  }

  async check(options: RequestOptions): Promise<void> {
    await this.transport.unary(
      this.client.settings.bind(this.client),
      {},
      "read",
      options,
    );
  }
}
