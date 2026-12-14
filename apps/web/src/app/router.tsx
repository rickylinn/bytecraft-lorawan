import type { ComponentType } from "react";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { createBrowserRouter } from "react-router";
import { ApiError, setCsrfToken } from "@/lib/api";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { AppShell } from "@/features/shell/AppShell";
import { NotFound } from "@/features/status/states";
import { HomeRedirect } from "@/features/tenants/HomeRedirect";

/**
 * Loads a page's code when its route is first visited, so the initial bundle
 * holds only the shell and sign-in (M10 performance budget, ADR 073).
 */
function page<M>(
  load: () => Promise<M>,
  name: keyof M,
  props: Record<string, unknown> = {},
) {
  return async () => {
    const Page = (await load())[name] as ComponentType<Record<string, unknown>>;
    return { Component: () => <Page {...props} /> };
  };
}

/** A 401 anywhere means the session is gone: drop all identity data. */
function onApiError(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 401) return;
  const { pathname, search } = window.location;
  if (pathname === "/login") return;
  setCsrfToken(undefined);
  queryClient.clear();
  void router.navigate(`/login?next=${encodeURIComponent(pathname + search)}`, {
    replace: true,
  });
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onApiError }),
  mutationCache: new MutationCache({ onError: onApiError }),
  defaultOptions: {
    queries: {
      retry: (count, error) =>
        !(
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500
        ) && count < 2,
      refetchOnWindowFocus: true,
    },
    mutations: { retry: false },
  },
});

export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <HomeRedirect /> },
          {
            path: "dashboard",
            lazy: page(
              () => import("@/features/monitoring/DashboardPage"),
              "DashboardPage",
            ),
          },
          {
            path: "regions",
            lazy: page(
              () => import("@/features/monitoring/RegionsPage"),
              "RegionsPage",
            ),
          },
          {
            path: "regions/:regionId",
            lazy: page(
              () => import("@/features/monitoring/RegionsPage"),
              "RegionPage",
            ),
          },
          {
            path: "tenants",
            lazy: page(
              () => import("@/features/tenants/TenantsPage"),
              "TenantsPage",
            ),
          },
          {
            path: "tenants/new",
            lazy: page(
              () => import("@/features/tenants/TenantFormPage"),
              "TenantFormPage",
            ),
          },
          {
            path: "tenants/:tenantId",
            lazy: page(
              () => import("@/features/tenants/TenantOverviewPage"),
              "TenantOverviewPage",
            ),
          },
          {
            path: "tenants/:tenantId/dashboard",
            lazy: page(
              () => import("@/features/tenant-dashboard/TenantDashboardPage"),
              "TenantDashboardPage",
            ),
          },
          {
            path: "tenants/:tenantId/edit",
            lazy: page(
              () => import("@/features/tenants/TenantFormPage"),
              "TenantFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/users",
            lazy: page(
              () => import("@/features/tenant-users/TenantUsersPage"),
              "TenantUsersPage",
            ),
          },
          {
            path: "tenants/:tenantId/users/:userId",
            lazy: page(
              () => import("@/features/tenant-users/TenantUserPage"),
              "TenantUserPage",
            ),
          },
          {
            path: "tenants/:tenantId/api-keys",
            lazy: page(
              () => import("@/features/api-keys/ApiKeysPage"),
              "ApiKeysPage",
            ),
          },
          {
            path: "tenants/:tenantId/gateways",
            lazy: page(
              () => import("@/features/gateways/GatewaysPage"),
              "GatewaysPage",
            ),
          },
          {
            path: "tenants/:tenantId/gateways/new",
            lazy: page(
              () => import("@/features/gateways/GatewayFormPage"),
              "GatewayFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/gateways/:gatewayId",
            lazy: page(
              () => import("@/features/gateways/GatewayPage"),
              "GatewayPage",
            ),
          },
          {
            path: "tenants/:tenantId/gateways/:gatewayId/edit",
            lazy: page(
              () => import("@/features/gateways/GatewayFormPage"),
              "GatewayFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/device-profiles",
            lazy: page(
              () => import("@/features/device-profiles/ProfilesPage"),
              "ProfilesPage",
            ),
          },
          {
            path: "tenants/:tenantId/device-profiles/new",
            lazy: page(
              () => import("@/features/device-profiles/ProfilePage"),
              "ProfilePage",
            ),
          },
          {
            path: "tenants/:tenantId/device-profiles/templates",
            lazy: page(
              () => import("@/features/device-profiles/LibraryPage"),
              "LibraryPage",
            ),
          },
          {
            path: "tenants/:tenantId/device-profiles/:profileId",
            lazy: page(
              () => import("@/features/device-profiles/ProfilePage"),
              "ProfilePage",
            ),
          },
          {
            path: "tenants/:tenantId/applications",
            lazy: page(
              () => import("@/features/applications/ApplicationsPage"),
              "ApplicationsPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/new",
            lazy: page(
              () => import("@/features/applications/ApplicationFormPage"),
              "ApplicationFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId",
            lazy: page(
              () => import("@/features/applications/ApplicationPage"),
              "ApplicationPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/edit",
            lazy: page(
              () => import("@/features/applications/ApplicationFormPage"),
              "ApplicationFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/devices",
            lazy: page(
              () => import("@/features/devices/DevicesPage"),
              "DevicesPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/devices/new",
            lazy: page(
              () => import("@/features/devices/DeviceFormPage"),
              "DeviceFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/devices/:devEui",
            lazy: page(
              () => import("@/features/devices/DevicePage"),
              "DevicePage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/devices/:devEui/edit",
            lazy: page(
              () => import("@/features/devices/DeviceFormPage"),
              "DeviceFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/integrations",
            lazy: page(
              () => import("@/features/applications/IntegrationsPage"),
              "IntegrationsPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/integrations/:kind",
            lazy: page(
              () => import("@/features/applications/IntegrationPage"),
              "IntegrationPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/integrations/:kind/new",
            lazy: page(
              () => import("@/features/applications/IntegrationPage"),
              "IntegrationPage",
              { create: true },
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/multicast-groups",
            lazy: page(
              () => import("@/features/advanced/MulticastGroupsPage"),
              "MulticastGroupsPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/multicast-groups/new",
            lazy: page(
              () => import("@/features/advanced/MulticastGroupFormPage"),
              "MulticastGroupFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/multicast-groups/:groupId",
            lazy: page(
              () => import("@/features/advanced/MulticastGroupPage"),
              "MulticastGroupPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/multicast-groups/:groupId/edit",
            lazy: page(
              () => import("@/features/advanced/MulticastGroupFormPage"),
              "MulticastGroupFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/relays",
            lazy: page(
              () => import("@/features/advanced/RelaysPage"),
              "RelaysPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/relays/:relayDevEui",
            lazy: page(
              () => import("@/features/advanced/RelaysPage"),
              "RelayPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/fuota",
            lazy: page(
              () => import("@/features/advanced/FuotaDeploymentsPage"),
              "FuotaDeploymentsPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/fuota/new",
            lazy: page(
              () => import("@/features/advanced/FuotaFormPage"),
              "FuotaFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/fuota/:deploymentId",
            lazy: page(
              () => import("@/features/advanced/FuotaDeploymentPage"),
              "FuotaDeploymentPage",
            ),
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/fuota/:deploymentId/edit",
            lazy: page(
              () => import("@/features/advanced/FuotaFormPage"),
              "FuotaFormPage",
            ),
          },
          {
            path: "tenants/:tenantId/relay-gateways",
            lazy: page(
              () => import("@/features/advanced/RelayGatewaysPage"),
              "RelayGatewaysPage",
            ),
          },
          {
            path: "tenants/:tenantId/relay-gateways/:relayId",
            lazy: page(
              () => import("@/features/advanced/RelayGatewaysPage"),
              "RelayGatewayPage",
            ),
          },
          {
            path: "device-profiles/global",
            lazy: page(
              () => import("@/features/device-profiles/LibraryPage"),
              "LibraryPage",
            ),
          },
          {
            path: "device-profiles/global/new",
            lazy: page(
              () => import("@/features/device-profiles/ProfilePage"),
              "ProfilePage",
            ),
          },
          {
            path: "device-profiles/global/:profileId",
            lazy: page(
              () => import("@/features/device-profiles/ProfilePage"),
              "ProfilePage",
            ),
          },
          {
            path: "device-profiles/catalog",
            lazy: page(
              () => import("@/features/device-profiles/LibraryPage"),
              "VendorsPage",
            ),
          },
          {
            path: "device-profiles/catalog/:vendorId",
            lazy: page(
              () => import("@/features/device-profiles/LibraryPage"),
              "VendorPage",
            ),
          },
          {
            path: "admin/users",
            lazy: page(() => import("@/features/users/UsersPage"), "UsersPage"),
          },
          {
            path: "admin/users/new",
            lazy: page(
              () => import("@/features/users/UserCreatePage"),
              "UserCreatePage",
            ),
          },
          {
            path: "admin/users/:userId",
            lazy: page(() => import("@/features/users/UserPage"), "UserPage"),
          },
          {
            path: "admin/api-keys",
            lazy: page(
              () => import("@/features/api-keys/ApiKeysPage"),
              "ApiKeysPage",
              { global: true },
            ),
          },
          {
            path: "account",
            lazy: page(
              () => import("@/features/account/AccountPage"),
              "AccountPage",
            ),
          },
          { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
]);
