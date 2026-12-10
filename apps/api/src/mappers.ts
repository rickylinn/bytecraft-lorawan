import type {
  GetTenantResponse,
  ListTenantsResponse,
  ProfileResponse,
} from "@bytecraft/chirpstack-client";
import { meResponse, tenantDetail, tenantList } from "@bytecraft/shared";
import type { MeResponse, TenantDetail, TenantList } from "@bytecraft/shared";
import { AppError } from "./http/errors.ts";

const iso = (value: Date | undefined) => value?.toISOString() ?? null;

const upstreamShape = () =>
  new AppError(
    502,
    "UPSTREAM_ERROR",
    "ChirpStack could not complete the operation.",
  );

/** Every response is parsed by its schema, which strips unknown fields. */
export function toMe(
  profile: ProfileResponse,
  session: {
    csrfToken: string;
    idleExpiresAt: number;
    absoluteExpiresAt: number;
  },
): MeResponse {
  if (!profile.user) throw upstreamShape();
  return meResponse.parse({
    user: {
      id: profile.user.id,
      email: profile.user.email,
      isAdmin: profile.user.isAdmin,
    },
    tenants: profile.tenants.map((tenant) => ({
      tenantId: tenant.tenantId,
      isAdmin: tenant.isAdmin,
      isDeviceAdmin: tenant.isDeviceAdmin,
      isGatewayAdmin: tenant.isGatewayAdmin,
    })),
    applications: profile.applications.map((link) => ({
      applicationId: link.applicationId,
      isReadOnly: link.isReadOnly,
    })),
    deviceProfiles: profile.deviceProfiles.map((link) => ({
      deviceProfileId: link.deviceProfileId,
    })),
    session: {
      csrfToken: session.csrfToken,
      idleExpiresAt: new Date(session.idleExpiresAt).toISOString(),
      absoluteExpiresAt: new Date(session.absoluteExpiresAt).toISOString(),
    },
  });
}

export function toTenantList(
  response: ListTenantsResponse,
  page: { limit: number; offset: number },
): TenantList {
  return tenantList.parse({
    items: response.result.map((tenant) => ({
      id: tenant.id,
      name: tenant.name,
      canHaveGateways: tenant.canHaveGateways,
      privateGatewaysUp: tenant.privateGatewaysUp,
      privateGatewaysDown: tenant.privateGatewaysDown,
      maxGatewayCount: tenant.maxGatewayCount,
      maxDeviceCount: tenant.maxDeviceCount,
      createdAt: iso(tenant.createdAt),
      updatedAt: iso(tenant.updatedAt),
    })),
    totalCount: response.totalCount,
    ...page,
  });
}

export function toTenantDetail(response: GetTenantResponse): TenantDetail {
  const tenant = response.tenant;
  if (!tenant) throw upstreamShape();
  return tenantDetail.parse({
    id: tenant.id,
    name: tenant.name,
    description: tenant.description,
    canHaveGateways: tenant.canHaveGateways,
    privateGatewaysUp: tenant.privateGatewaysUp,
    privateGatewaysDown: tenant.privateGatewaysDown,
    maxGatewayCount: tenant.maxGatewayCount,
    maxDeviceCount: tenant.maxDeviceCount,
    tags: tenant.tags,
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
  });
}
