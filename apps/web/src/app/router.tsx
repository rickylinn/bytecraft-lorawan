import { DeviceFormPage } from "@/features/devices/DeviceFormPage";
import { DevicePage } from "@/features/devices/DevicePage";
import { DevicesPage } from "@/features/devices/DevicesPage";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { createBrowserRouter } from "react-router";
import { ApiError, setCsrfToken } from "@/lib/api";
import { ApplicationsPage } from "@/features/applications/ApplicationsPage";
import { ApplicationPage } from "@/features/applications/ApplicationPage";
import { ApplicationFormPage } from "@/features/applications/ApplicationFormPage";
import { IntegrationsPage } from "@/features/applications/IntegrationsPage";
import { IntegrationPage } from "@/features/applications/IntegrationPage";
import { FuotaDeploymentPage } from "@/features/advanced/FuotaDeploymentPage";
import { FuotaDeploymentsPage } from "@/features/advanced/FuotaDeploymentsPage";
import { FuotaFormPage } from "@/features/advanced/FuotaFormPage";
import { MulticastGroupFormPage } from "@/features/advanced/MulticastGroupFormPage";
import { MulticastGroupPage } from "@/features/advanced/MulticastGroupPage";
import { MulticastGroupsPage } from "@/features/advanced/MulticastGroupsPage";
import {
  RelayGatewayPage,
  RelayGatewaysPage,
} from "@/features/advanced/RelayGatewaysPage";
import { RelayPage, RelaysPage } from "@/features/advanced/RelaysPage";
import { AccountPage } from "@/features/account/AccountPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { AppShell } from "@/features/shell/AppShell";
import { NotFound } from "@/features/status/states";
import { HomeRedirect } from "@/features/tenants/HomeRedirect";
import { DashboardPage } from "@/features/monitoring/DashboardPage";
import { RegionPage, RegionsPage } from "@/features/monitoring/RegionsPage";
import { TenantOverviewPage } from "@/features/tenants/TenantOverviewPage";
import { TenantsPage } from "@/features/tenants/TenantsPage";
import { TenantFormPage } from "@/features/tenants/TenantFormPage";
import { TenantUsersPage } from "@/features/tenant-users/TenantUsersPage";
import { TenantUserPage } from "@/features/tenant-users/TenantUserPage";
import { ApiKeysPage } from "@/features/api-keys/ApiKeysPage";
import { UsersPage } from "@/features/users/UsersPage";
import { UserCreatePage } from "@/features/users/UserCreatePage";
import { UserPage } from "@/features/users/UserPage";
import { GatewaysPage } from "@/features/gateways/GatewaysPage";
import { GatewayFormPage } from "@/features/gateways/GatewayFormPage";
import { GatewayPage } from "@/features/gateways/GatewayPage";
import { ProfilesPage } from "@/features/device-profiles/ProfilesPage";
import { ProfilePage } from "@/features/device-profiles/ProfilePage";
import {
  LibraryPage,
  VendorPage,
  VendorsPage,
} from "@/features/device-profiles/LibraryPage";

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
          { path: "dashboard", element: <DashboardPage /> },
          { path: "regions", element: <RegionsPage /> },
          { path: "regions/:regionId", element: <RegionPage /> },
          { path: "tenants", element: <TenantsPage /> },
          { path: "tenants/new", element: <TenantFormPage /> },
          { path: "tenants/:tenantId", element: <TenantOverviewPage /> },
          { path: "tenants/:tenantId/edit", element: <TenantFormPage /> },
          { path: "tenants/:tenantId/users", element: <TenantUsersPage /> },
          {
            path: "tenants/:tenantId/users/:userId",
            element: <TenantUserPage />,
          },
          { path: "tenants/:tenantId/api-keys", element: <ApiKeysPage /> },
          { path: "tenants/:tenantId/gateways", element: <GatewaysPage /> },
          {
            path: "tenants/:tenantId/gateways/new",
            element: <GatewayFormPage />,
          },
          {
            path: "tenants/:tenantId/gateways/:gatewayId",
            element: <GatewayPage />,
          },
          {
            path: "tenants/:tenantId/gateways/:gatewayId/edit",
            element: <GatewayFormPage />,
          },
          {
            path: "tenants/:tenantId/device-profiles",
            element: <ProfilesPage />,
          },
          {
            path: "tenants/:tenantId/device-profiles/new",
            element: <ProfilePage />,
          },
          {
            path: "tenants/:tenantId/device-profiles/templates",
            element: <LibraryPage />,
          },
          {
            path: "tenants/:tenantId/device-profiles/:profileId",
            element: <ProfilePage />,
          },
          {
            path: "tenants/:tenantId/applications",
            element: <ApplicationsPage />,
          },
          {
            path: "tenants/:tenantId/applications/new",
            element: <ApplicationFormPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId",
            element: <ApplicationPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/edit",
            element: <ApplicationFormPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/devices",
            element: <DevicesPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/devices/new",
            element: <DeviceFormPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/devices/:devEui",
            element: <DevicePage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/devices/:devEui/edit",
            element: <DeviceFormPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/integrations",
            element: <IntegrationsPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/integrations/:kind",
            element: <IntegrationPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/integrations/:kind/new",
            element: <IntegrationPage create />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/multicast-groups",
            element: <MulticastGroupsPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/multicast-groups/new",
            element: <MulticastGroupFormPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/multicast-groups/:groupId",
            element: <MulticastGroupPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/multicast-groups/:groupId/edit",
            element: <MulticastGroupFormPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/relays",
            element: <RelaysPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/relays/:relayDevEui",
            element: <RelayPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/fuota",
            element: <FuotaDeploymentsPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/fuota/new",
            element: <FuotaFormPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/fuota/:deploymentId",
            element: <FuotaDeploymentPage />,
          },
          {
            path: "tenants/:tenantId/applications/:applicationId/fuota/:deploymentId/edit",
            element: <FuotaFormPage />,
          },
          {
            path: "tenants/:tenantId/relay-gateways",
            element: <RelayGatewaysPage />,
          },
          {
            path: "tenants/:tenantId/relay-gateways/:relayId",
            element: <RelayGatewayPage />,
          },
          { path: "device-profiles/global", element: <LibraryPage /> },
          { path: "device-profiles/global/new", element: <ProfilePage /> },
          {
            path: "device-profiles/global/:profileId",
            element: <ProfilePage />,
          },
          { path: "device-profiles/catalog", element: <VendorsPage /> },
          {
            path: "device-profiles/catalog/:vendorId",
            element: <VendorPage />,
          },
          { path: "admin/users", element: <UsersPage /> },
          { path: "admin/users/new", element: <UserCreatePage /> },
          { path: "admin/users/:userId", element: <UserPage /> },
          { path: "admin/api-keys", element: <ApiKeysPage global /> },
          { path: "account", element: <AccountPage /> },
          { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
]);
