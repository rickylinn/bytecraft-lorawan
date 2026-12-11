import { ApplicationServiceClient } from "./generated/api/application.js";
import { advancedClient } from "./advanced.js";
import { deviceClient } from "./devices.js";
import { DeviceProfileServiceClient } from "./generated/api/device_profile.js";
import type { DeviceProfile } from "./generated/api/device_profile.js";
import { GatewayServiceClient } from "./generated/api/gateway.js";
import { TenantServiceClient } from "./generated/api/tenant.js";
import type {
  ListTenantsRequest,
  Tenant,
  TenantUser,
} from "./generated/api/tenant.js";
import type { User } from "./generated/api/user.js";
import { UserServiceClient } from "./generated/api/user.js";
import type {
  Gateway,
  GetGatewayDutyCycleMetricsRequest,
  GetGatewayMetricsRequest,
  ListGatewaysRequest,
} from "./generated/api/gateway.js";
import type { LoginRequest } from "./internal/service.js";
import { InternalService } from "./internal/service.js";
import { Transport } from "./transport.js";
import type { ConnectionOptions, RequestOptions, Unary } from "./transport.js";

export { DeviceOrder } from "./devices.js";
export * from "./advanced.js";
export type {
  Device,
  DeviceActivation,
  DeviceKeys,
  GetDeviceLinkMetricsResponse,
  GetDeviceMetricsResponse,
  GetDeviceResponse,
} from "./devices.js";
export { ChirpStackError } from "./errors.js";
export { VERIFIED_UPSTREAM_VERSION } from "./compat/v4_20_2.js";
export type { ConnectionOptions, RequestOptions } from "./transport.js";
export type { ProfileResponse } from "./generated/api/internal.js";
export type {
  GetTenantResponse,
  GetTenantUserResponse,
  ListTenantsResponse,
  ListTenantUsersResponse,
  Tenant,
  TenantUser,
} from "./generated/api/tenant.js";
export type {
  GetUserResponse,
  ListUsersResponse,
  User,
} from "./generated/api/user.js";
export type { ListApiKeysResponse } from "./generated/api/internal.js";
export type {
  Application,
  AwsSnsIntegration,
  AzureServiceBusIntegration,
  BlynkIntegration,
  GcpPubSubIntegration,
  GenerateMqttIntegrationClientCertificateResponse,
  GetApplicationResponse,
  HttpIntegration,
  IftttIntegration,
  InfluxDbIntegration,
  ListApplicationDeviceProfilesResponse,
  ListApplicationDeviceTagsResponse,
  ListApplicationsResponse,
  ListIntegrationsResponse,
  MyDevicesIntegration,
  PilotThingsIntegration,
  ThingsBoardIntegration,
} from "./generated/api/application.js";
export {
  Encoding,
  InfluxDbPrecision,
  InfluxDbVersion,
  IntegrationKind,
} from "./generated/api/application.js";
import type {
  Application,
  AwsSnsIntegration,
  AzureServiceBusIntegration,
  BlynkIntegration,
  GcpPubSubIntegration,
  HttpIntegration,
  IftttIntegration,
  InfluxDbIntegration,
  MyDevicesIntegration,
  PilotThingsIntegration,
  ThingsBoardIntegration,
} from "./generated/api/application.js";

/** Per-application integration messages, by ByteCraft's URL name. */
export type IntegrationMessages = {
  http: HttpIntegration;
  influxdb: InfluxDbIntegration;
  thingsboard: ThingsBoardIntegration;
  mydevices: MyDevicesIntegration;
  "gcp-pub-sub": GcpPubSubIntegration;
  "aws-sns": AwsSnsIntegration;
  "azure-service-bus": AzureServiceBusIntegration;
  "pilot-things": PilotThingsIntegration;
  ifttt: IftttIntegration;
  blynk: BlynkIntegration;
};
export type IntegrationName = keyof IntegrationMessages;

/** The four RPCs of each integration kind (ApplicationService). */
const INTEGRATION_RPCS = {
  http: "HttpIntegration",
  influxdb: "InfluxDbIntegration",
  thingsboard: "ThingsBoardIntegration",
  mydevices: "MyDevicesIntegration",
  "gcp-pub-sub": "GcpPubSubIntegration",
  "aws-sns": "AwsSnsIntegration",
  "azure-service-bus": "AzureServiceBusIntegration",
  "pilot-things": "PilotThingsIntegration",
  ifttt: "IftttIntegration",
  blynk: "BlynkIntegration",
} as const satisfies Record<IntegrationName, string>;
export type {
  AppLayerParams,
  DeviceProfileListItem,
  GetDeviceProfileDeviceResponse,
  GetDeviceProfileResponse,
  GetDeviceProfileVendorResponse,
  ListDeviceProfileDevicesResponse,
  ListDeviceProfileVendorsResponse,
  ListDeviceProfilesResponse,
  Measurement,
} from "./generated/api/device_profile.js";
/** Message helpers: `DeviceProfile.fromPartial` gives proto3 defaults. */
export {
  CadPeriodicity,
  DeviceProfile,
  CodecRuntime,
  MeasurementKind,
  RelayModeActivation,
  SecondChAckOffset,
  Ts003Version,
  Ts004Version,
  Ts005Version,
} from "./generated/api/device_profile.js";
export type {
  GetDevicesSummaryResponse,
  GetGatewaysSummaryResponse,
  GetRegionResponse,
  GlobalSearchResponse,
  GlobalSearchResult,
  ListRegionsResponse,
  LogItem,
} from "./generated/api/internal.js";
export type {
  GenerateGatewayClientCertificateResponse,
  Gateway,
  GatewayListItem,
  GetGatewayDutyCycleMetricsResponse,
  GetGatewayMetricsResponse,
  GetGatewayResponse,
  ListGatewaysResponse,
} from "./generated/api/gateway.js";
export {
  GatewayState,
  ListGatewaysRequest_OrderBy,
} from "./generated/api/gateway.js";
export type { Location, Metric } from "./generated/common/common.js";
export {
  Aggregation,
  MacVersion,
  MetricKind,
  RegParamsRevision,
  Region,
} from "./generated/common/common.js";

type Page = { limit: number; offset: number };

export function createChirpStackClient(config: ConnectionOptions) {
  const transport = new Transport(config);
  const internal = new InternalService(transport);
  const gateways = transport.client(GatewayServiceClient);
  const applications = transport.client(ApplicationServiceClient);
  const devices = deviceClient(transport);
  const advanced = advancedClient(transport);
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
        // --- Tenants (create/update/delete: global admin upstream) ---
        createTenant: (tenant: Tenant, options: RequestOptions = {}) =>
          transport.unary(
            tenants.create.bind(tenants),
            { tenant },
            "write",
            options,
            token,
          ),
        /** Replaces every field: callers must merge with a fresh Get first. */
        updateTenant: (tenant: Tenant, options: RequestOptions = {}) =>
          transport.unary(
            tenants.update.bind(tenants),
            { tenant },
            "write",
            options,
            token,
          ),
        deleteTenant: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            tenants.delete.bind(tenants),
            { id },
            "write",
            options,
            token,
          ),

        // --- Tenant memberships ---
        listTenantUsers: (
          tenantId: string,
          input: Page,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            tenants.listUsers.bind(tenants),
            { tenantId, ...input },
            "read",
            options,
            token,
          ),
        getTenantUser: (
          tenantId: string,
          userId: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            tenants.getUser.bind(tenants),
            { tenantId, userId },
            "read",
            options,
            token,
          ),
        /**
         * v4.20.2 resolves the email before checking permission, so callers
         * must confirm the session may add users first (ADR 036).
         */
        addTenantUser: (tenantUser: TenantUser, options: RequestOptions = {}) =>
          transport.unary(
            tenants.addUser.bind(tenants),
            { tenantUser },
            "write",
            options,
            token,
          ),
        /** Replaces flags and links: callers must merge with GetUser first. */
        updateTenantUser: (
          tenantUser: TenantUser,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            tenants.updateUser.bind(tenants),
            { tenantUser },
            "write",
            options,
            token,
          ),
        deleteTenantUser: (
          tenantId: string,
          userId: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            tenants.deleteUser.bind(tenants),
            { tenantId, userId },
            "write",
            options,
            token,
          ),

        // --- Global users ---
        listUsers: (input: Page, options: RequestOptions = {}) =>
          transport.unary(
            users.list.bind(users),
            input,
            "read",
            options,
            token,
          ),
        getUser: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            users.get.bind(users),
            { id },
            "read",
            options,
            token,
          ),
        /** The password is sent once and never kept by ByteCraft. */
        createUser: (
          user: User,
          password: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            users.create.bind(users),
            { user, password, tenants: [] },
            "write",
            options,
            token,
          ),
        /** Replaces every field: callers must merge with a fresh Get first. */
        updateUser: (user: User, options: RequestOptions = {}) =>
          transport.unary(
            users.update.bind(users),
            { user },
            "write",
            options,
            token,
          ),
        deleteUser: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            users.delete.bind(users),
            { id },
            "write",
            options,
            token,
          ),

        // --- API keys (InternalService, version-isolated) ---
        listApiKeys: (
          scope: { tenantId: string } | { admin: true },
          input: Page,
          options: RequestOptions = {},
        ) =>
          internal.listApiKeys(
            token,
            {
              ...input,
              isAdmin: "admin" in scope,
              tenantId: "tenantId" in scope ? scope.tenantId : "",
            },
            options,
          ),
        createApiKey: (
          scope: { tenantId: string } | { admin: true },
          input: { name: string; isReadOnly: boolean },
          options: RequestOptions = {},
        ) =>
          internal.createApiKey(
            token,
            {
              id: "",
              ...input,
              isAdmin: "admin" in scope,
              tenantId: "tenantId" in scope ? scope.tenantId : "",
            },
            options,
          ),
        deleteApiKey: (id: string, options: RequestOptions = {}) =>
          internal.deleteApiKey(token, id, options),

        // --- Applications and integrations (M6) ---
        createApplication: (
          application: Application,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            applications.create.bind(applications),
            { application },
            "write",
            options,
            token,
          ),
        /** Replaces name, description and tags; merge first (ADR 038). */
        updateApplication: (
          application: Application,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            applications.update.bind(applications),
            { application },
            "write",
            options,
            token,
          ),
        deleteApplication: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            applications.delete.bind(applications),
            { id },
            "write",
            options,
            token,
          ),
        listIntegrations: (
          applicationId: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            applications.listIntegrations.bind(applications),
            { applicationId },
            "read",
            options,
            token,
          ),
        listApplicationDeviceProfiles: (
          applicationId: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            applications.listDeviceProfiles.bind(applications),
            { applicationId },
            "read",
            options,
            token,
          ),
        listApplicationDeviceTags: (
          applicationId: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            applications.listDeviceTags.bind(applications),
            { applicationId },
            "read",
            options,
            token,
          ),
        /** The stored integration, credentials included: never return it. */
        getIntegration: async <K extends IntegrationName>(
          kind: K,
          applicationId: string,
          options: RequestOptions = {},
        ): Promise<IntegrationMessages[K] | undefined> => {
          const method = `get${INTEGRATION_RPCS[kind]}` as const;
          const call = (
            applications[method] as unknown as Unary<
              { applicationId: string },
              { integration?: IntegrationMessages[K] }
            >
          ).bind(applications);
          const response = await transport.unary(
            call,
            { applicationId },
            "read",
            options,
            token,
          );
          return response.integration;
        },
        createIntegration: <K extends IntegrationName>(
          kind: K,
          integration: IntegrationMessages[K],
          options: RequestOptions = {},
        ) => {
          const method = `create${INTEGRATION_RPCS[kind]}` as const;
          const call = (
            applications[method] as unknown as Unary<
              { integration: IntegrationMessages[K] },
              unknown
            >
          ).bind(applications);
          return transport.unary(
            call,
            { integration },
            "write",
            options,
            token,
            "resource",
            "createIntegration",
          );
        },
        /** Replaces every field; merge over getIntegration first (ADR 055). */
        updateIntegration: <K extends IntegrationName>(
          kind: K,
          integration: IntegrationMessages[K],
          options: RequestOptions = {},
        ) => {
          const method = `update${INTEGRATION_RPCS[kind]}` as const;
          const call = (
            applications[method] as unknown as Unary<
              { integration: IntegrationMessages[K] },
              unknown
            >
          ).bind(applications);
          return transport.unary(
            call,
            { integration },
            "write",
            options,
            token,
          );
        },
        deleteIntegration: (
          kind: IntegrationName,
          applicationId: string,
          options: RequestOptions = {},
        ) => {
          const method = `delete${INTEGRATION_RPCS[kind]}` as const;
          const call = (
            applications[method] as unknown as Unary<
              { applicationId: string },
              unknown
            >
          ).bind(applications);
          return transport.unary(
            call,
            { applicationId },
            "write",
            options,
            token,
          );
        },
        /** Issues a new MQTT client certificate; the key is returned only here. */
        generateMqttIntegrationClientCertificate: (
          applicationId: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            applications.generateMqttIntegrationClientCertificate.bind(
              applications,
            ),
            { applicationId },
            "write",
            options,
            token,
          ),

        // --- Selection options for membership links ---
        listApplications: (
          tenantId: string,
          input: Page & { search: string },
          options: RequestOptions = {},
        ) =>
          transport.unary(
            applications.list.bind(applications),
            { tenantId, ...input },
            "read",
            options,
            token,
          ),
        listDeviceProfiles: (
          tenantId: string,
          input: Page & { search: string },
          options: RequestOptions = {},
        ) =>
          transport.unary(
            profiles.list.bind(profiles),
            {
              tenantId,
              ...input,
              deviceId: "",
              globalOnly: false,
              tenantOnly: true,
            },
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
        createGateway: (gateway: Gateway, options: RequestOptions = {}) =>
          transport.unary(
            gateways.create.bind(gateways),
            { gateway },
            "write",
            options,
            token,
          ),
        /** Replaces the editable fields; merge first (ADR 038). */
        updateGateway: (gateway: Gateway, options: RequestOptions = {}) =>
          transport.unary(
            gateways.update.bind(gateways),
            { gateway },
            "write",
            options,
            token,
          ),
        deleteGateway: (gatewayId: string, options: RequestOptions = {}) =>
          transport.unary(
            gateways.delete.bind(gateways),
            { gatewayId },
            "write",
            options,
            token,
          ),
        /** Issues a new client certificate; the key is returned only here. */
        generateGatewayClientCertificate: (
          gatewayId: string,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            gateways.generateClientCertificate.bind(gateways),
            { gatewayId },
            "write",
            options,
            token,
          ),
        getGatewayMetrics: (
          input: GetGatewayMetricsRequest,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            gateways.getMetrics.bind(gateways),
            input,
            "read",
            options,
            token,
          ),
        getGatewayDutyCycleMetrics: (
          input: GetGatewayDutyCycleMetricsRequest,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            gateways.getDutyCycleMetrics.bind(gateways),
            input,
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
        ...devices(token),
        ...advanced(token),
        getDeviceProfile: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            profiles.get.bind(profiles),
            { id },
            "read",
            options,
            token,
          ),
        /** An empty tenantId creates a global profile (global admins). */
        createDeviceProfile: (
          deviceProfile: DeviceProfile,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            profiles.create.bind(profiles),
            { deviceProfile },
            "write",
            options,
            token,
          ),
        /** Replaces every editable field; merge with Get first (ADR 038). */
        updateDeviceProfile: (
          deviceProfile: DeviceProfile,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            profiles.update.bind(profiles),
            { deviceProfile },
            "write",
            options,
            token,
          ),
        deleteDeviceProfile: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            profiles.delete.bind(profiles),
            { id },
            "write",
            options,
            token,
          ),
        /** Global profiles only, optionally of one vendor-catalog device. */
        listGlobalDeviceProfiles: (
          input: Page & { search: string; deviceId: string },
          options: RequestOptions = {},
        ) =>
          transport.unary(
            profiles.list.bind(profiles),
            { ...input, tenantId: "", globalOnly: true, tenantOnly: false },
            "read",
            options,
            token,
          ),
        getDeviceProfileByProfileId: (
          vendorId: number,
          vendorProfileId: number,
          options: RequestOptions = {},
        ) =>
          transport.unary(
            profiles.getByProfileId.bind(profiles),
            { vendorId, vendorProfileId },
            "read",
            options,
            token,
          ),
        listProfileVendors: (input: Page, options: RequestOptions = {}) =>
          transport.unary(
            profiles.listVendors.bind(profiles),
            input,
            "read",
            options,
            token,
          ),
        getProfileVendor: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            profiles.getVendor.bind(profiles),
            { id },
            "read",
            options,
            token,
          ),
        deleteProfileVendor: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            profiles.deleteVendor.bind(profiles),
            { id },
            "write",
            options,
            token,
          ),
        listProfileDevices: (
          input: Page & { vendorId: string },
          options: RequestOptions = {},
        ) =>
          transport.unary(
            profiles.listDevices.bind(profiles),
            input,
            "read",
            options,
            token,
          ),
        getProfileDevice: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            profiles.getDevice.bind(profiles),
            { id },
            "read",
            options,
            token,
          ),
        deleteProfileDevice: (id: string, options: RequestOptions = {}) =>
          transport.unary(
            profiles.deleteDevice.bind(profiles),
            { id },
            "write",
            options,
            token,
          ),
        listAdrAlgorithms: (options: RequestOptions = {}) =>
          transport.unary(
            profiles.listAdrAlgorithms.bind(profiles),
            {},
            "read",
            options,
            token,
          ),
        listRegions: (options: RequestOptions = {}) =>
          internal.listRegions(token, options),
        getRegion: (id: string, options: RequestOptions = {}) =>
          internal.getRegion(token, id, options),
        // --- M8: summaries, search, live streams -----------------------
        globalSearch: (
          input: { search: string; limit: number; offset: number },
          options: RequestOptions = {},
        ) => internal.globalSearch(token, input, options),
        getDevicesSummary: (tenantId: string, options: RequestOptions = {}) =>
          internal.devicesSummary(token, tenantId, options),
        getGatewaysSummary: (tenantId: string, options: RequestOptions = {}) =>
          internal.gatewaysSummary(token, tenantId, options),
        streamGatewayFrames: (gatewayId: string, signal: AbortSignal) =>
          internal.streamGatewayFrames(token, gatewayId, signal),
        streamDeviceFrames: (devEui: string, signal: AbortSignal) =>
          internal.streamDeviceFrames(token, devEui, signal),
        streamDeviceEvents: (devEui: string, signal: AbortSignal) =>
          internal.streamDeviceEvents(token, devEui, signal),
      };
    },
  };
}

export type ChirpStackClient = ReturnType<typeof createChirpStackClient>;
export type ChirpStackUser = Awaited<ReturnType<ChirpStackClient["login"]>>;
