// M9 adapters: multicast groups, relays, relay gateways and FUOTA deployments.
// Each call runs with the caller's own token; writes are never retried.
import { FuotaServiceClient } from "./generated/api/fuota.js";
import type {
  FuotaDeployment,
  ListFuotaDeploymentsRequest,
} from "./generated/api/fuota.js";
import { GatewayServiceClient } from "./generated/api/gateway.js";
import type { RelayGateway } from "./generated/api/gateway.js";
import { MulticastGroupServiceClient } from "./generated/api/multicast_group.js";
import type {
  ListMulticastGroupsRequest,
  MulticastGroup,
  MulticastGroupQueueItem,
} from "./generated/api/multicast_group.js";
import { RelayServiceClient } from "./generated/api/relay.js";
import type { RequestOptions, Transport } from "./transport.js";

export {
  MulticastGroupSchedulingType,
  MulticastGroupType,
} from "./generated/api/multicast_group.js";
export { RequestFragmentationSessionStatus } from "./generated/api/fuota.js";
export type {
  FuotaDeployment,
  FuotaDeploymentDeviceListItem,
  FuotaDeploymentGatewayListItem,
  FuotaDeploymentJob,
  FuotaDeploymentListItem,
  GetFuotaDeploymentResponse,
} from "./generated/api/fuota.js";
export type {
  GetRelayGatewayResponse,
  RelayGateway,
  RelayGatewayListItem,
} from "./generated/api/gateway.js";
export type {
  GetMulticastGroupResponse,
  MulticastGroup,
  MulticastGroupListItem,
  MulticastGroupQueueItem,
} from "./generated/api/multicast_group.js";
export type {
  RelayDeviceListItem,
  RelayListItem,
} from "./generated/api/relay.js";

type Page = { limit: number; offset: number };

export function advancedClient(transport: Transport) {
  const multicast = transport.client(MulticastGroupServiceClient);
  const relays = transport.client(RelayServiceClient);
  const gateways = transport.client(GatewayServiceClient);
  const fuota = transport.client(FuotaServiceClient);
  return (token: string) => ({
    // MulticastGroupService
    listMulticastGroups: (
      input: Partial<ListMulticastGroupsRequest> & Page,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.list.bind(multicast),
        { search: "", applicationId: "", devEui: "", tenantId: "", ...input },
        "read",
        options,
        token,
      ),
    getMulticastGroup: (id: string, options: RequestOptions = {}) =>
      transport.unary(
        multicast.get.bind(multicast),
        { id },
        "read",
        options,
        token,
      ),
    createMulticastGroup: (
      multicastGroup: MulticastGroup,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.create.bind(multicast),
        { multicastGroup },
        "write",
        options,
        token,
      ),
    updateMulticastGroup: (
      multicastGroup: MulticastGroup,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.update.bind(multicast),
        { multicastGroup },
        "write",
        options,
        token,
      ),
    deleteMulticastGroup: (id: string, options: RequestOptions = {}) =>
      transport.unary(
        multicast.delete.bind(multicast),
        { id },
        "write",
        options,
        token,
      ),
    addMulticastDevice: (
      multicastGroupId: string,
      devEui: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.addDevice.bind(multicast),
        { multicastGroupId, devEui },
        "write",
        options,
        token,
      ),
    removeMulticastDevice: (
      multicastGroupId: string,
      devEui: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.removeDevice.bind(multicast),
        { multicastGroupId, devEui },
        "write",
        options,
        token,
      ),
    addMulticastGateway: (
      multicastGroupId: string,
      gatewayId: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.addGateway.bind(multicast),
        { multicastGroupId, gatewayId },
        "write",
        options,
        token,
      ),
    removeMulticastGateway: (
      multicastGroupId: string,
      gatewayId: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.removeGateway.bind(multicast),
        { multicastGroupId, gatewayId },
        "write",
        options,
        token,
      ),
    enqueueMulticast: (
      queueItem: MulticastGroupQueueItem,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.enqueue.bind(multicast),
        { queueItem },
        "write",
        options,
        token,
      ),
    flushMulticastQueue: (
      multicastGroupId: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.flushQueue.bind(multicast),
        { multicastGroupId },
        "write",
        options,
        token,
      ),
    listMulticastQueue: (
      multicastGroupId: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        multicast.listQueue.bind(multicast),
        { multicastGroupId },
        "read",
        options,
        token,
      ),

    // RelayService
    listRelays: (
      applicationId: string,
      page: Page,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        relays.list.bind(relays),
        { applicationId, ...page },
        "read",
        options,
        token,
      ),
    listRelayDevices: (
      relayDevEui: string,
      page: Page,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        relays.listDevices.bind(relays),
        { relayDevEui, ...page },
        "read",
        options,
        token,
      ),
    addRelayDevice: (
      relayDevEui: string,
      deviceDevEui: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        relays.addDevice.bind(relays),
        { relayDevEui, deviceDevEui },
        "write",
        options,
        token,
      ),
    removeRelayDevice: (
      relayDevEui: string,
      deviceDevEui: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        relays.removeDevice.bind(relays),
        { relayDevEui, deviceDevEui },
        "write",
        options,
        token,
      ),

    // GatewayService relay (mesh) gateways
    listRelayGateways: (
      tenantId: string,
      page: Page,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        gateways.listRelayGateways.bind(gateways),
        { tenantId, ...page },
        "read",
        options,
        token,
      ),
    getRelayGateway: (
      tenantId: string,
      relayId: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        gateways.getRelayGateway.bind(gateways),
        { tenantId, relayId },
        "read",
        options,
        token,
      ),
    updateRelayGateway: (
      relayGateway: RelayGateway,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        gateways.updateRelayGateway.bind(gateways),
        { relayGateway },
        "write",
        options,
        token,
      ),
    deleteRelayGateway: (
      tenantId: string,
      relayId: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        gateways.deleteRelayGateway.bind(gateways),
        { tenantId, relayId },
        "write",
        options,
        token,
      ),

    // FuotaService
    listFuotaDeployments: (
      input: Partial<ListFuotaDeploymentsRequest> & Page,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.listDeployments.bind(fuota),
        { applicationId: "", tenantId: "", ...input },
        "read",
        options,
        token,
      ),
    getFuotaDeployment: (id: string, options: RequestOptions = {}) =>
      transport.unary(
        fuota.getDeployment.bind(fuota),
        { id },
        "read",
        options,
        token,
      ),
    createFuotaDeployment: (
      deployment: FuotaDeployment,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.createDeployment.bind(fuota),
        { deployment },
        "write",
        options,
        token,
      ),
    updateFuotaDeployment: (
      deployment: FuotaDeployment,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.updateDeployment.bind(fuota),
        { deployment },
        "write",
        options,
        token,
      ),
    deleteFuotaDeployment: (id: string, options: RequestOptions = {}) =>
      transport.unary(
        fuota.deleteDeployment.bind(fuota),
        { id },
        "write",
        options,
        token,
      ),
    startFuotaDeployment: (id: string, options: RequestOptions = {}) =>
      transport.unary(
        fuota.startDeployment.bind(fuota),
        { id },
        "write",
        options,
        token,
      ),
    addFuotaDevices: (
      fuotaDeploymentId: string,
      devEuis: string[],
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.addDevices.bind(fuota),
        { fuotaDeploymentId, devEuis },
        "write",
        options,
        token,
      ),
    removeFuotaDevices: (
      fuotaDeploymentId: string,
      devEuis: string[],
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.removeDevices.bind(fuota),
        { fuotaDeploymentId, devEuis },
        "write",
        options,
        token,
      ),
    listFuotaDevices: (
      fuotaDeploymentId: string,
      page: Page,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.listDevices.bind(fuota),
        { fuotaDeploymentId, ...page },
        "read",
        options,
        token,
      ),
    addFuotaGateways: (
      fuotaDeploymentId: string,
      gatewayIds: string[],
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.addGateways.bind(fuota),
        { fuotaDeploymentId, gatewayIds },
        "write",
        options,
        token,
      ),
    removeFuotaGateways: (
      fuotaDeploymentId: string,
      gatewayIds: string[],
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.removeGateways.bind(fuota),
        { fuotaDeploymentId, gatewayIds },
        "write",
        options,
        token,
      ),
    listFuotaGateways: (
      fuotaDeploymentId: string,
      page: Page,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        fuota.listGateways.bind(fuota),
        { fuotaDeploymentId, ...page },
        "read",
        options,
        token,
      ),
    listFuotaJobs: (fuotaDeploymentId: string, options: RequestOptions = {}) =>
      transport.unary(
        fuota.listJobs.bind(fuota),
        { fuotaDeploymentId },
        "read",
        options,
        token,
      ),
  });
}
