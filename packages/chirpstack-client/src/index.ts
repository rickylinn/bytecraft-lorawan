import { ApplicationServiceClient } from "./generated/api/application.js";
import { DeviceServiceClient } from "./generated/api/device.js";
import { DeviceProfileServiceClient } from "./generated/api/device_profile.js";
import { GatewayServiceClient } from "./generated/api/gateway.js";
import type { ListGatewaysRequest } from "./generated/api/gateway.js";
import type { LoginRequest } from "./internal/service.js";
import { InternalService } from "./internal/service.js";
import { Transport } from "./transport.js";
import type { ConnectionOptions, RequestOptions } from "./transport.js";

export { ChirpStackError } from "./errors.js";
export { VERIFIED_UPSTREAM_VERSION } from "./compat/v4_20_2.js";
export type { ConnectionOptions, RequestOptions } from "./transport.js";

export function createChirpStackClient(config: ConnectionOptions) {
  const transport = new Transport(config);
  const internal = new InternalService(transport);
  const gateways = transport.client(GatewayServiceClient);
  const applications = transport.client(ApplicationServiceClient);
  const devices = transport.client(DeviceServiceClient);
  const profiles = transport.client(DeviceProfileServiceClient);

  return {
    check: (request: RequestOptions = {}) => internal.check(request),
    close: () => transport.channel.close(),
    async login(input: LoginRequest, request: RequestOptions = {}) {
      const token = await internal.login(input, request);
      return {
        profile: (options: RequestOptions = {}) =>
          internal.profile(token, options),
        getVersion: (options: RequestOptions = {}) =>
          internal.version(token, options),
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
