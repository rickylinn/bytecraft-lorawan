import { z } from "zod";
import type { ZodType } from "zod";
import {
  applicationCreated,
  applicationDetail,
  applicationInput,
  applicationList,
  applicationPatch,
  applicationUsage,
  integrationCreate,
  integrationDetail,
  integrationKind,
  integrationKinds,
  integrationList,
  integrationPatch,
  mqttCertificate,
  adrAlgorithms,
  apiKeyCreate,
  apiKeyCreated,
  apiKeyList,
  authSettings,
  createdResponse,
  devEui,
  deviceActivationInput,
  deviceActivationReveal,
  deviceActivationState,
  deviceBulkInput,
  deviceBulkResult,
  deviceConfirmation,
  deviceCreated,
  deviceDetail,
  deviceEnqueue,
  deviceEnqueued,
  deviceInput,
  deviceKeysInput,
  deviceKeysPatch,
  deviceKeysReveal,
  deviceKeysState,
  deviceList,
  deviceListQuery,
  deviceNextDownlinkCounter,
  devicePatch,
  deviceQueue,
  randomDevAddr,
  deviceProfileCopy,
  deviceProfileDetail,
  deviceProfileInput,
  deviceProfileList,
  deviceProfilePatch,
  errorBody,
  gatewayCertificate,
  gatewayCreate,
  gatewayCreated,
  gatewayDetail,
  gatewayDutyCycle,
  gatewayId,
  gatewayList,
  gatewayListQuery,
  gatewayMetrics,
  gatewayMetricsQuery,
  gatewayPatch,
  globalProfileQuery,
  listQuery,
  loginRequest,
  meResponse,
  pageQuery,
  passwordChangeRequest,
  passwordReset,
  profileDeviceDetail,
  profileDeviceList,
  profileVendor,
  profileVendorList,
  regionConfigId,
  regionDetail,
  regionOptions,
  tenantDetail,
  tenantInput,
  tenantList,
  tenantPatch,
  tenantUserAdd,
  tenantUserDetail,
  tenantUserList,
  tenantUserPatch,
  userCreate,
  userDetail,
  userList,
  userPatch,
  uuid,
  vendorProfileQuery,
  devEui as devEuiSchema,
  deviceLinkMetrics,
  deviceMetrics,
  deviceMetricsQuery,
  logItem,
  networkSummary,
  searchQuery,
  searchResponse,
  serverVersion,
  streamEnd,
  confirmation,
  fuotaDetail,
  fuotaDeviceList,
  fuotaDevicesInput,
  fuotaGatewayList,
  fuotaGatewaysInput,
  fuotaInput,
  fuotaJobs,
  fuotaList,
  fuotaPatch,
  memberDeviceList,
  memberGatewayList,
  multicastDeviceInput,
  multicastEnqueue,
  multicastEnqueued,
  multicastGatewayInput,
  multicastGroupDetail,
  multicastGroupInput,
  multicastGroupList,
  multicastGroupPatch,
  multicastKeysReveal,
  multicastQueue,
  relayDeviceInput,
  relayDeviceList,
  relayGatewayDetail,
  relayGatewayList,
  relayGatewayPatch,
  relayId,
  relayList,
} from "@bytecraft/shared";

type Route = {
  method: "get" | "post" | "patch" | "delete";
  path: string;
  summary: string;
  session: boolean;
  csrf?: boolean;
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
  /** undefined: 204 No Content. */
  response?: ZodType;
  /** Success status when a response body is returned (default 200). */
  status?: 200 | 201;
  /** Server-sent events: `item` events of this schema, then one `end` (ADR 064). */
  eventStream?: boolean;
  errors: number[];
};

/** Contract of every /api/v1 route. A test fails if the app and this list diverge. */
export const apiRoutes: Route[] = [
  {
    method: "get",
    path: "/api/v1/auth/settings",
    summary: "Safe login capabilities of the upstream server",
    session: false,
    response: authSettings,
    errors: [503, 504],
  },
  {
    method: "post",
    path: "/api/v1/auth/login",
    summary: "Authenticate with ChirpStack and start a session",
    session: false,
    body: loginRequest,
    response: meResponse,
    errors: [400, 401, 403, 415, 429, 503, 504],
  },
  {
    method: "post",
    path: "/api/v1/auth/logout",
    summary: "End the current session",
    session: false,
    csrf: true,
    errors: [403],
  },
  {
    method: "get",
    path: "/api/v1/auth/me",
    summary: "Live upstream profile and session details",
    session: true,
    response: meResponse,
    errors: [401, 503, 504],
  },
  {
    method: "post",
    path: "/api/v1/auth/password",
    summary: "Change the signed-in user's password (re-authenticates)",
    session: true,
    csrf: true,
    body: passwordChangeRequest,
    errors: [400, 401, 403, 429, 503, 504],
  },
  {
    method: "get",
    path: "/api/v1/tenants",
    summary: "Tenants visible to the user (upstream-filtered)",
    session: true,
    query: listQuery,
    response: tenantList,
    errors: [400, 401, 403, 503, 504],
  },
  {
    method: "get",
    path: "/api/v1/tenants/{tenantId}",
    summary: "Tenant detail",
    session: true,
    params: z.object({ tenantId: uuid }),
    response: tenantDetail,
    errors: [400, 401, 403, 404, 503, 504],
  },
  ...adminRoutes(),
  ...gatewayRoutes(),
  ...profileRoutes(),
  ...applicationRoutes(),
  ...deviceRoutes(),
  ...monitoringRoutes(),
  ...advancedRoutes(),
];

function gatewayRoutes(): Route[] {
  const tenant = z.object({ tenantId: uuid });
  const gateway = z.object({ tenantId: uuid, gatewayId });
  const read = [400, 401, 403, 404, 503, 504];
  const write = [400, 401, 403, 404, 409, 503, 504];
  const route = (r: Omit<Route, "session" | "csrf">): Route => ({
    ...r,
    session: true,
    ...(r.method !== "get" && { csrf: true }),
  });
  const base = "/api/v1/tenants/{tenantId}/gateways";
  return [
    route({
      method: "get",
      path: base,
      summary: "Tenant gateways with ChirpStack's own state and last-seen time",
      params: tenant,
      query: gatewayListQuery,
      response: gatewayList,
      errors: read,
    }),
    route({
      method: "post",
      path: base,
      summary: "Register a gateway (global, tenant or gateway administrators)",
      params: tenant,
      body: gatewayCreate,
      response: gatewayCreated,
      status: 201,
      errors: write,
    }),
    route({
      method: "get",
      path: `${base}/{gatewayId}`,
      summary: "Gateway detail; 404 when it belongs to another tenant",
      params: gateway,
      response: gatewayDetail,
      errors: read,
    }),
    route({
      method: "patch",
      path: `${base}/{gatewayId}`,
      summary: "Update gateway fields (merged with the current gateway)",
      params: gateway,
      body: gatewayPatch,
      response: gatewayDetail,
      errors: write,
    }),
    route({
      method: "delete",
      path: `${base}/{gatewayId}`,
      summary: "Delete a gateway",
      params: gateway,
      errors: write,
    }),
    route({
      method: "get",
      path: `${base}/{gatewayId}/metrics`,
      summary:
        "Packet metrics for a bounded range (24h hourly, 31d daily, 1y monthly)",
      params: gateway,
      query: gatewayMetricsQuery,
      response: gatewayMetrics,
      errors: read,
    }),
    route({
      method: "get",
      path: `${base}/{gatewayId}/duty-cycle-metrics`,
      summary: "Duty-cycle load for the last hour, per minute",
      params: gateway,
      response: gatewayDutyCycle,
      errors: read,
    }),
    route({
      method: "post",
      path: `${base}/{gatewayId}/certificate`,
      summary: "Issue a gateway client certificate; the key is returned once",
      params: gateway,
      response: gatewayCertificate,
      errors: [...write, 501],
    }),
  ];
}

function adminRoutes(): Route[] {
  const tenant = z.object({ tenantId: uuid });
  const user = z.object({ userId: uuid });
  const member = z.object({ tenantId: uuid, userId: uuid });
  const read = [400, 401, 403, 404, 503, 504];
  const write = [400, 401, 403, 404, 409, 503, 504];
  const route = (r: Omit<Route, "session" | "csrf">): Route => ({
    ...r,
    session: true,
    ...(r.method !== "get" && { csrf: true }),
  });
  return [
    route({
      method: "post",
      path: "/api/v1/tenants",
      summary: "Create a tenant (global administrators)",
      body: tenantInput,
      response: createdResponse,
      status: 201,
      errors: write,
    }),
    route({
      method: "patch",
      path: "/api/v1/tenants/{tenantId}",
      summary: "Update tenant fields (merged with the current tenant)",
      params: tenant,
      body: tenantPatch,
      response: tenantDetail,
      errors: write,
    }),
    route({
      method: "delete",
      path: "/api/v1/tenants/{tenantId}",
      summary: "Delete a tenant and everything in it",
      params: tenant,
      errors: write,
    }),
    route({
      method: "get",
      path: "/api/v1/tenants/{tenantId}/users",
      summary: "Tenant members",
      params: tenant,
      query: pageQuery,
      response: tenantUserList,
      errors: read,
    }),
    route({
      method: "post",
      path: "/api/v1/tenants/{tenantId}/users",
      summary: "Add an existing user to the tenant by email",
      params: tenant,
      body: tenantUserAdd,
      errors: write,
    }),
    route({
      method: "get",
      path: "/api/v1/tenants/{tenantId}/users/{userId}",
      summary: "Tenant membership with application and device profile links",
      params: member,
      response: tenantUserDetail,
      errors: read,
    }),
    route({
      method: "patch",
      path: "/api/v1/tenants/{tenantId}/users/{userId}",
      summary: "Change membership permissions",
      params: member,
      body: tenantUserPatch,
      response: tenantUserDetail,
      errors: write,
    }),
    route({
      method: "delete",
      path: "/api/v1/tenants/{tenantId}/users/{userId}",
      summary: "Remove a user from the tenant",
      params: member,
      errors: write,
    }),
    route({
      method: "get",
      path: "/api/v1/users",
      summary: "All users (global administrators)",
      query: pageQuery,
      response: userList,
      errors: read,
    }),
    route({
      method: "post",
      path: "/api/v1/users",
      summary: "Create a user",
      body: userCreate,
      response: createdResponse,
      status: 201,
      errors: write,
    }),
    route({
      method: "get",
      path: "/api/v1/users/{userId}",
      summary: "User detail",
      params: user,
      response: userDetail,
      errors: read,
    }),
    route({
      method: "patch",
      path: "/api/v1/users/{userId}",
      summary: "Update user fields (merged with the current user)",
      params: user,
      body: userPatch,
      response: userDetail,
      errors: write,
    }),
    route({
      method: "delete",
      path: "/api/v1/users/{userId}",
      summary: "Delete a user",
      params: user,
      errors: write,
    }),
    route({
      method: "post",
      path: "/api/v1/users/{userId}/password",
      summary: "Set another user's password",
      params: user,
      body: passwordReset,
      errors: write,
    }),
    route({
      method: "get",
      path: "/api/v1/api-keys",
      summary: "Global API keys (no tokens)",
      query: pageQuery,
      response: apiKeyList,
      errors: read,
    }),
    route({
      method: "post",
      path: "/api/v1/api-keys",
      summary: "Create a global API key; the token is returned once",
      body: apiKeyCreate,
      response: apiKeyCreated,
      status: 201,
      errors: write,
    }),
    route({
      method: "delete",
      path: "/api/v1/api-keys/{keyId}",
      summary: "Revoke a global API key",
      params: z.object({ keyId: uuid }),
      errors: write,
    }),
    route({
      method: "get",
      path: "/api/v1/tenants/{tenantId}/api-keys",
      summary: "Tenant API keys (no tokens)",
      params: tenant,
      query: pageQuery,
      response: apiKeyList,
      errors: read,
    }),
    route({
      method: "post",
      path: "/api/v1/tenants/{tenantId}/api-keys",
      summary: "Create a tenant API key; the token is returned once",
      params: tenant,
      body: apiKeyCreate,
      response: apiKeyCreated,
      status: 201,
      errors: write,
    }),
    route({
      method: "delete",
      path: "/api/v1/tenants/{tenantId}/api-keys/{keyId}",
      summary: "Revoke a tenant API key",
      params: z.object({ tenantId: uuid, keyId: uuid }),
      errors: write,
    }),
  ];
}

function profileRoutes(): Route[] {
  const tenant = z.object({ tenantId: uuid });
  const profile = z.object({ tenantId: uuid, profileId: uuid });
  const global = z.object({ profileId: uuid });
  const vendor = z.object({ vendorId: uuid });
  const device = z.object({ vendorId: uuid, deviceId: uuid });
  const read = [400, 401, 403, 404, 503, 504];
  const write = [400, 401, 403, 404, 413, 502, 503, 504];
  const route = (r: Omit<Route, "session" | "csrf">): Route => ({
    ...r,
    session: true,
    ...(r.method !== "get" && { csrf: true }),
  });
  const base = "/api/v1/tenants/{tenantId}/device-profiles";
  const globalBase = "/api/v1/global-device-profiles";
  const vendors = "/api/v1/profile-vendors";
  return [
    route({
      method: "get",
      path: base,
      summary: "Tenant device profiles (tenant members; search and paging)",
      params: tenant,
      query: listQuery,
      response: deviceProfileList,
      errors: read,
    }),
    route({
      method: "post",
      path: base,
      summary:
        "Create a tenant device profile (global, tenant or device administrators)",
      params: tenant,
      body: deviceProfileInput,
      response: createdResponse,
      status: 201,
      errors: write,
    }),
    route({
      method: "post",
      path: `${base}/copy`,
      summary:
        "Copy a global device profile into the tenant as an editable profile",
      params: tenant,
      body: deviceProfileCopy,
      response: createdResponse,
      status: 201,
      errors: write,
    }),
    route({
      method: "get",
      path: `${base}/{profileId}`,
      summary: "Tenant device profile; 404 when it belongs elsewhere",
      params: profile,
      response: deviceProfileDetail,
      errors: read,
    }),
    route({
      method: "patch",
      path: `${base}/{profileId}`,
      summary: "Update fields; unspecified fields keep their stored values",
      params: profile,
      body: deviceProfilePatch,
      response: deviceProfileDetail,
      errors: write,
    }),
    route({
      method: "delete",
      path: `${base}/{profileId}`,
      summary:
        "Delete a tenant device profile; ChirpStack also deletes its devices",
      params: profile,
      errors: write,
    }),
    route({
      method: "get",
      path: globalBase,
      summary: "Global device profiles (every signed-in user)",
      query: globalProfileQuery,
      response: deviceProfileList,
      errors: read,
    }),
    route({
      method: "post",
      path: globalBase,
      summary: "Create a global device profile (global administrators)",
      body: deviceProfileInput,
      response: createdResponse,
      status: 201,
      errors: write,
    }),
    route({
      method: "get",
      path: `${globalBase}/by-vendor-profile`,
      summary: "Global device profile by vendor ID and vendor profile ID",
      query: vendorProfileQuery,
      response: deviceProfileDetail,
      errors: read,
    }),
    route({
      method: "get",
      path: `${globalBase}/{profileId}`,
      summary: "Global device profile; 404 for a tenant profile",
      params: global,
      response: deviceProfileDetail,
      errors: read,
    }),
    route({
      method: "patch",
      path: `${globalBase}/{profileId}`,
      summary: "Update a global device profile (global administrators)",
      params: global,
      body: deviceProfilePatch,
      response: deviceProfileDetail,
      errors: write,
    }),
    route({
      method: "delete",
      path: `${globalBase}/{profileId}`,
      summary:
        "Delete a global device profile and, in ChirpStack, every device using it",
      params: global,
      errors: write,
    }),
    route({
      method: "get",
      path: vendors,
      summary: "Device catalog vendors (every signed-in user)",
      query: pageQuery,
      response: profileVendorList,
      errors: read,
    }),
    route({
      method: "get",
      path: `${vendors}/{vendorId}`,
      summary: "Device catalog vendor",
      params: vendor,
      response: profileVendor,
      errors: read,
    }),
    route({
      method: "delete",
      path: `${vendors}/{vendorId}`,
      summary:
        "Delete a catalog vendor with its devices and global profiles (global administrators)",
      params: vendor,
      errors: write,
    }),
    route({
      method: "get",
      path: `${vendors}/{vendorId}/devices`,
      summary: "Catalog devices of a vendor",
      params: vendor,
      query: pageQuery,
      response: profileDeviceList,
      errors: read,
    }),
    route({
      method: "get",
      path: `${vendors}/{vendorId}/devices/{deviceId}`,
      summary: "Catalog device; 404 when it belongs to another vendor",
      params: device,
      response: profileDeviceDetail,
      errors: read,
    }),
    route({
      method: "delete",
      path: `${vendors}/{vendorId}/devices/{deviceId}`,
      summary:
        "Delete a catalog device with its global profiles (global administrators)",
      params: device,
      errors: write,
    }),
    route({
      method: "get",
      path: "/api/v1/metadata/adr-algorithms",
      summary: "ADR algorithms the server offers",
      response: adrAlgorithms,
      errors: read,
    }),
    route({
      method: "get",
      path: "/api/v1/metadata/regions",
      summary: "Region configurations enabled on the server",
      response: regionOptions,
      errors: read,
    }),
    route({
      method: "get",
      path: "/api/v1/metadata/regions/{regionConfigId}",
      summary: "Region defaults and uplink channels, for profile forms",
      params: z.object({ regionConfigId }),
      response: regionDetail,
      errors: read,
    }),
  ];
}

const schema = (value: ZodType, io: "input" | "output") =>
  z.toJSONSchema(value, { io, unrepresentable: "any" });

function parameters(value: ZodType | undefined, location: "path" | "query") {
  if (!value) return [];
  const json = schema(value, "input") as {
    properties?: Record<string, unknown>;
    required?: string[];
  };
  return Object.entries(json.properties ?? {}).map(([name, property]) => ({
    name,
    in: location,
    required: location === "path" || (json.required ?? []).includes(name),
    schema: property,
  }));
}

export function openApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of apiRoutes) {
    const responses: Record<string, unknown> = route.response
      ? {
          [route.status ?? 200]: {
            description: "Success",
            content: route.eventStream
              ? {
                  "text/event-stream": {
                    schema: { type: "string" },
                    "x-bytecraft-events": {
                      item: schema(route.response, "output"),
                      end: schema(streamEnd, "output"),
                    },
                  },
                }
              : {
                  "application/json": {
                    schema: schema(route.response, "output"),
                  },
                },
          },
        }
      : { 204: { description: "No content" } };
    for (const status of route.errors) {
      responses[status] = {
        description: "Error",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/Error" },
          },
        },
      };
    }
    paths[route.path] = {
      ...paths[route.path],
      [route.method]: {
        summary: route.summary,
        security: route.session ? [{ session: [] }] : [],
        parameters: [
          ...parameters(route.params, "path"),
          ...parameters(route.query, "query"),
          ...(route.csrf
            ? [
                {
                  name: "x-csrf-token",
                  in: "header",
                  required: true,
                  schema: { type: "string" },
                },
              ]
            : []),
        ],
        ...(route.body && {
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: schema(route.body, "input") },
            },
          },
        }),
        responses,
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "ByteCraft LoRaWAN API",
      version: "0.2.0",
      description:
        "Same-origin BFF contract. State-changing requests require a same-origin Origin and JSON bodies; signed-in writes also need the session CSRF token.",
    },
    paths,
    components: {
      schemas: { Error: schema(errorBody, "output") },
      securitySchemes: {
        session: {
          type: "apiKey",
          in: "cookie",
          name: "bytecraft_session",
          description:
            "HttpOnly session cookie; __Host-bytecraft_session on HTTPS origins.",
        },
      },
    },
  };
}

export const renderOpenApi = () =>
  `${JSON.stringify(openApiDocument(), null, 2)}\n`;

function applicationRoutes(): Route[] {
  const tenant = z.object({ tenantId: uuid });
  const application = z.object({ tenantId: uuid, applicationId: uuid });
  const integration = z.object({
    tenantId: uuid,
    applicationId: uuid,
    kind: integrationKind,
  });
  const read = [400, 401, 403, 404, 503, 504];
  const write = [400, 401, 403, 404, 409, 502, 503, 504];
  const route = (r: Omit<Route, "session" | "csrf">): Route => ({
    ...r,
    session: true,
    ...(r.method !== "get" && { csrf: true }),
  });
  const base = "/api/v1/tenants/{tenantId}/applications";
  const one = `${base}/{applicationId}`;
  const creates = z.union(
    integrationKinds.map((kind) => integrationCreate(kind)),
  );
  const patches = z.union(
    integrationKinds.map((kind) => integrationPatch(kind)),
  );
  return [
    route({
      method: "get",
      path: base,
      summary:
        "Applications the user may see (administrators: all; others: linked applications)",
      params: tenant,
      query: listQuery,
      response: applicationList,
      errors: read,
    }),
    route({
      method: "post",
      path: base,
      summary:
        "Create an application (global, tenant or device administrators)",
      params: tenant,
      body: applicationInput,
      response: applicationCreated,
      status: 201,
      errors: write,
    }),
    route({
      method: "get",
      path: one,
      summary: "Application; 404 when it belongs to another tenant",
      params: application,
      response: applicationDetail,
      errors: read,
    }),
    route({
      method: "patch",
      path: one,
      summary: "Update name, description or tags; others keep their values",
      params: application,
      body: applicationPatch,
      response: applicationDetail,
      errors: write,
    }),
    route({
      method: "delete",
      path: one,
      summary:
        "Delete the application with its devices, integrations and multicast groups",
      params: application,
      errors: write,
    }),
    route({
      method: "get",
      path: `${one}/usage`,
      summary:
        "Device profiles and device tags used by the application's devices",
      params: application,
      response: applicationUsage,
      errors: read,
    }),
    route({
      method: "get",
      path: `${one}/integrations`,
      summary: "Configured integrations and MQTT certificate availability",
      params: application,
      response: integrationList,
      errors: read,
    }),
    route({
      method: "get",
      path: `${one}/integrations/{kind}`,
      summary:
        "Integration settings; credentials are reported as set or not, never returned",
      params: integration,
      response: integrationDetail,
      errors: read,
    }),
    route({
      method: "post",
      path: `${one}/integrations/{kind}`,
      summary: "Configure an integration (application writers)",
      params: integration,
      body: creates,
      response: integrationDetail,
      status: 201,
      errors: write,
    }),
    route({
      method: "patch",
      path: `${one}/integrations/{kind}`,
      summary: "Change settings; omitted credentials keep their stored values",
      params: integration,
      body: patches,
      response: integrationDetail,
      errors: write,
    }),
    route({
      method: "delete",
      path: `${one}/integrations/{kind}`,
      summary: "Remove an integration",
      params: integration,
      errors: write,
    }),
    route({
      method: "post",
      path: `${one}/integrations/mqtt/certificate`,
      summary:
        "Issue an MQTT client certificate; returned once with no-store (ADR 056)",
      params: application,
      response: mqttCertificate,
      errors: [...write, 501],
    }),
  ];
}

function deviceRoutes(): Route[] {
  const collection =
    "/api/v1/tenants/{tenantId}/applications/{applicationId}/devices";
  const device = `${collection}/{devEui}`;
  const scope = z.object({ tenantId: uuid, applicationId: uuid });
  const resource = scope.extend({ devEui });
  const route = (
    method: Route["method"],
    path: string,
    summary: string,
    extra: Partial<Pick<Route, "query" | "body" | "response" | "status">> = {},
  ): Route => ({
    method,
    path,
    summary,
    session: true,
    csrf: method !== "get",
    params: path.includes("{itemId}")
      ? resource.extend({ itemId: uuid })
      : path.includes("{devEui}")
        ? resource
        : scope,
    errors:
      method === "get"
        ? [400, 401, 403, 404, 503, 504]
        : [400, 401, 403, 404, 409, 429, 503, 504],
    ...extra,
  });
  return [
    route("get", collection, "List devices", {
      query: deviceListQuery,
      response: deviceList,
    }),
    route("post", collection, "Register a device", {
      body: deviceInput,
      response: deviceCreated,
      status: 201,
    }),
    route(
      "post",
      `${collection}/bulk-state`,
      "Enable or disable selected devices",
      { body: deviceBulkInput, response: deviceBulkResult },
    ),
    route("get", device, "Get device configuration without secret values", {
      response: deviceDetail,
    }),
    route("patch", device, "Update device configuration", {
      body: devicePatch,
    }),
    route("delete", device, "Delete a device", { body: deviceConfirmation }),
    route("get", `${device}/keys`, "Check whether OTAA keys are configured", {
      response: deviceKeysState,
    }),
    route("post", `${device}/keys`, "Create OTAA device keys", {
      body: deviceKeysInput,
    }),
    route("patch", `${device}/keys`, "Replace supplied OTAA device keys", {
      body: deviceKeysPatch,
    }),
    route("delete", `${device}/keys`, "Delete OTAA device keys", {
      body: deviceConfirmation,
    }),
    route(
      "post",
      `${device}/keys/reveal`,
      "Explicitly reveal OTAA device keys",
      { body: deviceConfirmation, response: deviceKeysReveal },
    ),
    route("post", `${device}/reset-nonces`, "Reset device nonces", {
      body: deviceConfirmation,
    }),
    route("get", `${device}/activation`, "Get session metadata without keys", {
      response: deviceActivationState,
    }),
    route(
      "post",
      `${device}/activation`,
      "Activate an ABP profile with a manual session",
      { body: deviceActivationInput },
    ),
    route(
      "post",
      `${device}/activation/reveal`,
      "Explicitly reveal available session keys",
      { body: deviceConfirmation, response: deviceActivationReveal },
    ),
    route(
      "delete",
      `${device}/activation`,
      "Deactivate the device and flush its queue",
      { body: deviceConfirmation },
    ),
    route(
      "post",
      `${device}/random-dev-addr`,
      "Generate a DevAddr using the device tenant's prefixes",
      { response: randomDevAddr },
    ),
    route("get", `${device}/queue`, "List queued and pending downlinks", {
      response: deviceQueue,
    }),
    route("post", `${device}/queue`, "Enqueue a downlink", {
      body: deviceEnqueue,
      response: deviceEnqueued,
      status: 201,
    }),
    route(
      "get",
      `${device}/queue/next-frame-counter`,
      "Read the next downlink frame-counter estimate",
      { response: deviceNextDownlinkCounter },
    ),
    route(
      "delete",
      `${device}/queue/{itemId}`,
      "Remove an individual non-pending downlink",
      { body: deviceConfirmation },
    ),
    route("delete", `${device}/queue`, "Flush the downlink queue", {
      body: deviceConfirmation,
    }),
  ];
}

function monitoringRoutes(): Route[] {
  const read = [400, 401, 403, 404, 503, 504];
  const stream = [400, 401, 403, 404, 429, 503, 504];
  const tenant = z.object({ tenantId: uuid });
  const device = z.object({
    tenantId: uuid,
    applicationId: uuid,
    devEui: devEuiSchema,
  });
  const gateway = z.object({ tenantId: uuid, gatewayId });
  const devicePath =
    "/api/v1/tenants/{tenantId}/applications/{applicationId}/devices/{devEui}";
  const get = (r: Omit<Route, "session" | "method">): Route => ({
    ...r,
    method: "get",
    session: true,
  });
  return [
    get({
      path: "/api/v1/dashboard/summary",
      summary: "Server-wide device and gateway counts (global administrators)",
      response: networkSummary,
      errors: read,
    }),
    get({
      path: "/api/v1/tenants/{tenantId}/dashboard/summary",
      summary: "Tenant device and gateway counts (any tenant member, ADR 063)",
      params: tenant,
      response: networkSummary,
      errors: read,
    }),
    get({
      path: "/api/v1/search",
      summary: "Tenants, applications, devices and gateways the user may see",
      query: searchQuery,
      response: searchResponse,
      errors: read,
    }),
    get({
      path: "/api/v1/metadata/version",
      summary: "ChirpStack server version (global administrators)",
      response: serverVersion,
      errors: read,
    }),
    get({
      path: `${devicePath}/metrics`,
      summary: "Device profile measurements over a bounded range",
      params: device,
      query: deviceMetricsQuery,
      response: deviceMetrics,
      errors: read,
    }),
    get({
      path: `${devicePath}/link-metrics`,
      summary: "Received packets, RSSI, SNR and errors over a bounded range",
      params: device,
      query: deviceMetricsQuery,
      response: deviceLinkMetrics,
      errors: read,
    }),
    get({
      path: "/api/v1/tenants/{tenantId}/gateways/{gatewayId}/frames/stream",
      summary: "Live gateway LoRaWAN frames (server-sent events, ADR 064)",
      params: gateway,
      response: logItem,
      eventStream: true,
      errors: stream,
    }),
    get({
      path: `${devicePath}/frames/stream`,
      summary: "Live device LoRaWAN frames (server-sent events, ADR 064)",
      params: device,
      response: logItem,
      eventStream: true,
      errors: stream,
    }),
    get({
      path: `${devicePath}/events/stream`,
      summary: "Live device events (server-sent events, ADR 064)",
      params: device,
      response: logItem,
      eventStream: true,
      errors: stream,
    }),
  ];
}

function advancedRoutes(): Route[] {
  const tenant = "/api/v1/tenants/{tenantId}";
  const app = `${tenant}/applications/{applicationId}`;
  const groups = `${app}/multicast-groups`;
  const group = `${groups}/{groupId}`;
  const relays = `${app}/relays`;
  const relayGateways = `${tenant}/relay-gateways`;
  const deployments = `${app}/fuota-deployments`;
  const deployment = `${deployments}/{deploymentId}`;
  const ids: Record<string, ZodType> = {
    tenantId: uuid,
    applicationId: uuid,
    groupId: uuid,
    devEui: devEuiSchema,
    gatewayId,
    relayDevEui: devEuiSchema,
    relayId,
    deploymentId: uuid,
  };
  const route = (
    method: Route["method"],
    path: string,
    summary: string,
    extra: Partial<Pick<Route, "query" | "body" | "response" | "status">> = {},
  ): Route => ({
    method,
    path,
    summary,
    session: true,
    csrf: method !== "get",
    params: z.object(
      Object.fromEntries(
        [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => [
          name!,
          ids[name!]!,
        ]),
      ),
    ),
    errors:
      method === "get"
        ? [400, 401, 403, 404, 503, 504]
        : [400, 401, 403, 404, 409, 413, 429, 503, 504],
    ...extra,
  });
  return [
    route("get", groups, "List the application's multicast groups", {
      query: listQuery,
      response: multicastGroupList,
    }),
    route("post", groups, "Create a multicast group", {
      body: multicastGroupInput,
      response: createdResponse,
      status: 201,
    }),
    route("get", group, "Get a multicast group without its keys", {
      response: multicastGroupDetail,
    }),
    route("patch", group, "Update a multicast group", {
      body: multicastGroupPatch,
    }),
    route("delete", group, "Delete a multicast group", { body: confirmation }),
    route("post", `${group}/keys/reveal`, "Confirmed multicast key reveal", {
      body: confirmation,
      response: multicastKeysReveal,
    }),
    route("get", `${group}/devices`, "List member devices", {
      query: listQuery,
      response: memberDeviceList,
    }),
    route("post", `${group}/devices`, "Add a device of this application", {
      body: multicastDeviceInput,
    }),
    route("delete", `${group}/devices/{devEui}`, "Remove a member device", {
      body: confirmation,
    }),
    route("get", `${group}/gateways`, "List member gateways", {
      query: listQuery,
      response: memberGatewayList,
    }),
    route("post", `${group}/gateways`, "Add a gateway of this tenant", {
      body: multicastGatewayInput,
    }),
    route("delete", `${group}/gateways/{gatewayId}`, "Remove a gateway", {
      body: confirmation,
    }),
    route("get", `${group}/queue`, "List the multicast queue", {
      response: multicastQueue,
    }),
    route("post", `${group}/queue`, "Confirmed multicast enqueue (bytes)", {
      body: multicastEnqueue,
      response: multicastEnqueued,
      status: 201,
    }),
    route("delete", `${group}/queue`, "Confirmed multicast queue flush", {
      body: confirmation,
    }),
    route("get", relays, "List relay devices in the application", {
      query: pageQuery,
      response: relayList,
    }),
    route("get", `${relays}/{relayDevEui}/devices`, "List relayed devices", {
      query: pageQuery,
      response: relayDeviceList,
    }),
    route("post", `${relays}/{relayDevEui}/devices`, "Relay a device", {
      body: relayDeviceInput,
    }),
    route(
      "delete",
      `${relays}/{relayDevEui}/devices/{devEui}`,
      "Stop relaying a device",
      { body: confirmation },
    ),
    route("get", relayGateways, "List relay (mesh) gateways", {
      query: pageQuery,
      response: relayGatewayList,
    }),
    route("get", `${relayGateways}/{relayId}`, "Get a relay gateway", {
      response: relayGatewayDetail,
    }),
    route("patch", `${relayGateways}/{relayId}`, "Update a relay gateway", {
      body: relayGatewayPatch,
    }),
    route("delete", `${relayGateways}/{relayId}`, "Delete a relay gateway", {
      body: confirmation,
    }),
    route("get", deployments, "List FUOTA deployments", {
      query: pageQuery,
      response: fuotaList,
    }),
    route("post", deployments, "Create a FUOTA deployment with firmware", {
      body: fuotaInput,
      response: createdResponse,
      status: 201,
    }),
    route("get", deployment, "Get a deployment (firmware size and digest)", {
      response: fuotaDetail,
    }),
    route("patch", deployment, "Update a deployment before it starts", {
      body: fuotaPatch,
    }),
    route("delete", deployment, "Delete a FUOTA deployment", {
      body: confirmation,
    }),
    route("post", `${deployment}/start`, "Confirmed deployment start", {
      body: confirmation,
    }),
    route("get", `${deployment}/devices`, "List deployment devices", {
      query: pageQuery,
      response: fuotaDeviceList,
    }),
    route("post", `${deployment}/devices`, "Add devices (up to 100)", {
      body: fuotaDevicesInput,
    }),
    route("delete", `${deployment}/devices`, "Remove devices (up to 100)", {
      body: fuotaDevicesInput,
    }),
    route("get", `${deployment}/gateways`, "List deployment gateways", {
      query: pageQuery,
      response: fuotaGatewayList,
    }),
    route("post", `${deployment}/gateways`, "Add gateways (up to 100)", {
      body: fuotaGatewaysInput,
    }),
    route("delete", `${deployment}/gateways`, "Remove gateways (up to 100)", {
      body: fuotaGatewaysInput,
    }),
    route("get", `${deployment}/jobs`, "List deployment jobs", {
      response: fuotaJobs,
    }),
  ];
}
