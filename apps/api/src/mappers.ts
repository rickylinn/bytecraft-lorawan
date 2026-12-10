import type {
  GetTenantResponse,
  GetTenantUserResponse,
  GetUserResponse,
  ListApiKeysResponse,
  ListApplicationsResponse,
  ListDeviceProfilesResponse,
  ListTenantsResponse,
  ListTenantUsersResponse,
  ListUsersResponse,
  ProfileResponse,
} from "@bytecraft/chirpstack-client";
import {
  apiKeyList,
  meResponse,
  resourceOptionList,
  tenantDetail,
  tenantList,
  tenantUserDetail,
  tenantUserList,
  userDetail,
  userList,
} from "@bytecraft/shared";
import type {
  ApiKeyList,
  MeResponse,
  ResourceOptionList,
  TenantDetail,
  TenantList,
  TenantUserDetail,
  TenantUserList,
  UserDetail,
  UserList,
} from "@bytecraft/shared";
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
    devAddrPrefixes: tenant.devAddrPrefixes,
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
  });
}

type Page = { limit: number; offset: number };

export function toUserList(response: ListUsersResponse, page: Page): UserList {
  return userList.parse({
    items: response.result.map((user) => ({
      id: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
      isActive: user.isActive,
      createdAt: iso(user.createdAt),
      updatedAt: iso(user.updatedAt),
    })),
    totalCount: response.totalCount,
    ...page,
  });
}

export function toUserDetail(response: GetUserResponse): UserDetail {
  const user = response.user;
  if (!user) throw upstreamShape();
  return userDetail.parse({
    id: user.id,
    email: user.email,
    isAdmin: user.isAdmin,
    isActive: user.isActive,
    note: user.note,
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
  });
}

export function toTenantUserList(
  response: ListTenantUsersResponse,
  page: Page,
): TenantUserList {
  return tenantUserList.parse({
    items: response.result.map((member) => ({
      userId: member.userId,
      email: member.email,
      isAdmin: member.isAdmin,
      isDeviceAdmin: member.isDeviceAdmin,
      isGatewayAdmin: member.isGatewayAdmin,
      createdAt: iso(member.createdAt),
      updatedAt: iso(member.updatedAt),
    })),
    totalCount: response.totalCount,
    ...page,
  });
}

export function toTenantUserDetail(
  response: GetTenantUserResponse,
): TenantUserDetail {
  const member = response.tenantUser;
  if (!member) throw upstreamShape();
  return tenantUserDetail.parse({
    userId: member.userId,
    email: member.email,
    isAdmin: member.isAdmin,
    isDeviceAdmin: member.isDeviceAdmin,
    isGatewayAdmin: member.isGatewayAdmin,
    applications: member.applications.map((link) => ({
      applicationId: link.applicationId,
      isReadOnly: link.isReadOnly,
    })),
    deviceProfiles: member.deviceProfiles.map((link) => ({
      deviceProfileId: link.deviceProfileId,
    })),
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
  });
}

/** Lists never carry key tokens: ChirpStack returns them only on creation. */
export function toApiKeyList(
  response: ListApiKeysResponse,
  page: Page,
): ApiKeyList {
  return apiKeyList.parse({
    items: response.result.map((key) => ({
      id: key.id,
      name: key.name,
      isReadOnly: key.isReadOnly,
    })),
    totalCount: response.totalCount,
    ...page,
  });
}

export function toOptionList(
  response: ListApplicationsResponse | ListDeviceProfilesResponse,
  page: Page,
): ResourceOptionList {
  return resourceOptionList.parse({
    items: response.result.map((item) => ({ id: item.id, name: item.name })),
    totalCount: response.totalCount,
    ...page,
  });
}
