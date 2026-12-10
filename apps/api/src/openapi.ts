import { z } from "zod";
import type { ZodType } from "zod";
import {
  authSettings,
  errorBody,
  listQuery,
  loginRequest,
  meResponse,
  passwordChangeRequest,
  tenantDetail,
  tenantList,
  uuid,
} from "@bytecraft/shared";

type Route = {
  method: "get" | "post";
  path: string;
  summary: string;
  session: boolean;
  csrf?: boolean;
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
  /** undefined: 204 No Content. */
  response?: ZodType;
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
];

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
          200: {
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
