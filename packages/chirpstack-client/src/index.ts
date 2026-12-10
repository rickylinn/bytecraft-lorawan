import { ApplicationServiceClient } from "./generated/api/application.js";
import { DeviceServiceClient } from "./generated/api/device.js";
import { DeviceProfileServiceClient } from "./generated/api/device_profile.js";
import { GatewayServiceClient } from "./generated/api/gateway.js";
import { TenantServiceClient } from "./generated/api/tenant.js";
import type { ListTenantsRequest } from "./generated/api/tenant.js";
import { UserServiceClient } from "./generated/api/user.js";
import type { ListGatewaysRequest } from "./generated/api/gateway.js";
import type { LoginRequest } from "./internal/service.js";
import { InternalService } from "./internal/service.js";
import { Transport } from "./transport.js";
import type { ConnectionOptions, RequestOptions } from "./transport.js";

export { ChirpStackError } from "./errors.js";
export { VERIFIED_UPSTREAM_VERSION } from "./compat/v4_20_2.js";
export type { ConnectionOptions, RequestOptions } from "./transport.js";
export type { ProfileResponse } from "./generated/api/internal.js";
export type {
  GetTenantResponse,
  ListTenantsResponse,
} from "./generated/api/tenant.js";

export function createChirpStackClient(config: ConnectionOptions) {
  const transport = new Transport(config);
  const internal = new InternalService(transport);
  const gateways = transport.client(GatewayServiceClient);
  const applications = transport.client(ApplicationServiceClient);
  const devices = transport.client(DeviceServiceClient);
  const profiles = transport.client(DeviceProfileServiceClient);
  const tenants = transport.client(TenantServiceClient);
  const users = transport.client(UserServiceClient);

  return {
    check: (request: RequestOptions = {}) => internal.check(request),
    /** Anonymous login capabilities; callers must expose only safe fields. */
    settings: (request: RequestOptions = {}) => internal.settings(request),
    close: () => transport.channel.close(),
    async login(input: LoginRequest, request: RequestOptions = {}) {
      const token = await internal.login(input, request);
      return {
        profile: (options: RequestOptions = {}) =>
          internal.profile(token, options),
        getVersion: (options: RequestOptions = {}) =>
          internal.version(token, options),
        /** Upstream filters the result to the user's tenants unless global admin. */
        listTenants: (
          input: Pick<ListTenantsRequest, "limit" | "offset" | "search">,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            tenants.list.bind(tenants),
            { ...input, userId: "" },
            "read",
            options,
            token,
          ),
        getTenant: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            tenants.get.bind(tenants),
            { id },
            "read",
            options,
            token,
          ),
        updatePassword: (
          userId: string,
          password: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            users.updatePassword.bind(users),
            { userId, password },
            "write",
            options,
            token,
          ),
        listGateways: (
          input: ListGatewaysRequest,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            gateways.list.bind(gateways),
            input,
            "read",
            options,
            token,
          ),
        getGateway: (gatewayId: string, options: RequestOptions = {}) =>
          transport.unary(
            gateways.get.bind(gateways),
            { gatewayId },
            "read",
            options,
            token,
          ),
        getApplication: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            applications.get.bind(applications),
            { id },
            "read",
            options,
            token,
          ),
        getDevice: (devEui: string, options: RequestOptions = {}) =>
          transport.unary(
            devices.get.bind(devices),
            { devEui },
            "read",
            options,
            token,
          ),
        getDeviceProfile: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            profiles.get.bind(profiles),
            { id },
            "read",
            options,
            token,
          ),
      };
    },
  };
}

export type ChirpStackClient = ReturnType<typeof createChirpStackClient>;
export type ChirpStackUser = Awaited<ReturnType<ChirpStackClient["login"]>>;
