import { z } from "zod";
import type { ZodType } from "zod";
import {
  apiKeyCreate,
  apiKeyCreated,
  apiKeyList,
  authSettings,
  createdResponse,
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
  listQuery,
  loginRequest,
  meResponse,
  pageQuery,
  passwordChangeRequest,
  passwordReset,
  resourceOptionList,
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
    route({
      method: "get",
      path: "/api/v1/tenants/{tenantId}/applications",
      summary: "Application names for membership links",
      params: tenant,
      query: listQuery,
      response: resourceOptionList,
      errors: read,
    }),
    route({
      method: "get",
      path: "/api/v1/tenants/{tenantId}/device-profiles",
      summary: "Tenant device profile names for membership links",
      params: tenant,
      query: listQuery,
      response: resourceOptionList,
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
            content: {
              "application/json": { schema: schema(route.response, "output") },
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
      title: "Bytecraft LoRaWAN API",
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
