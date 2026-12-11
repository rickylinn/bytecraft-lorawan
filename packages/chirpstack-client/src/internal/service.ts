import { status } from "@grpc/grpc-js";
import { ChirpStackError } from "../errors.js";
import { InternalServiceClient } from "../generated/api/internal.js";
export type { LoginRequest } from "../generated/api/internal.js";
import type {
  ApiKey,
  ListApiKeysRequest,
  LoginRequest,
} from "../generated/api/internal.js";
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

  /** Global (isAdmin) or tenant-scoped keys; upstream enforces who may list. */
  listApiKeys(
    token: string,
    input: ListApiKeysRequest,
    options: RequestOptions,
  ) {
    return this.transport.unary(
      this.client.listApiKeys.bind(this.client),
      input,
      "read",
      options,
      token,
    );
  }

  /** The response carries the only copy of the new key's token. */
  createApiKey(token: string, apiKey: ApiKey, options: RequestOptions) {
    return this.transport.unary(
      this.client.createApiKey.bind(this.client),
      { apiKey },
      "write",
      options,
      token,
    );
  }

  deleteApiKey(token: string, id: string, options: RequestOptions) {
    return this.transport.unary(
      this.client.deleteApiKey.bind(this.client),
      { id },
      "write",
      options,
      token,
    );
  }

  /** Region configurations enabled on this server (any active user). */
  listRegions(token: string, options: RequestOptions) {
    return this.transport.unary(
      this.client.listRegions.bind(this.client),
      {},
      "read",
      options,
      token,
    );
  }

  /** One region configuration with its defaults and channels. */
  getRegion(token: string, id: string, options: RequestOptions) {
    return this.transport.unary(
      this.client.getRegion.bind(this.client),
      { id },
      "read",
      options,
      token,
    );
  }

  /** Upstream scopes results to the user (storage/search.rs). */
  globalSearch(
    token: string,
    input: { search: string; limit: number; offset: number },
    options: RequestOptions,
  ) {
    return this.transport.unary(
      this.client.globalSearch.bind(this.client),
      // int64 fields are strings in the generated messages.
      {
        search: input.search,
        limit: String(input.limit),
        offset: String(input.offset),
      },
      "read",
      options,
      token,
    );
  }

  /** Empty tenantId: server-wide, global administrators only. */
  devicesSummary(token: string, tenantId: string, options: RequestOptions) {
    return this.transport.unary(
      this.client.getDevicesSummary.bind(this.client),
      { tenantId },
      "read",
      options,
      token,
    );
  }

  gatewaysSummary(token: string, tenantId: string, options: RequestOptions) {
    return this.transport.unary(
      this.client.getGatewaysSummary.bind(this.client),
      { tenantId },
      "read",
      options,
      token,
    );
  }

  streamGatewayFrames(token: string, gatewayId: string, signal: AbortSignal) {
    return this.transport.serverStream(
      this.client.streamGatewayFrames.bind(this.client),
      { gatewayId },
      signal,
      token,
    );
  }

  streamDeviceFrames(token: string, devEui: string, signal: AbortSignal) {
    return this.transport.serverStream(
      this.client.streamDeviceFrames.bind(this.client),
      { devEui },
      signal,
      token,
    );
  }

  streamDeviceEvents(token: string, devEui: string, signal: AbortSignal) {
    return this.transport.serverStream(
      this.client.streamDeviceEvents.bind(this.client),
      { devEui },
      signal,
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
