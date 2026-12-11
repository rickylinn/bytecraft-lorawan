import {
  DeviceServiceClient,
  ListDevicesRequest,
} from "./generated/api/device.js";
import type {
  Device,
  DeviceActivation,
  DeviceKeys,
  DeviceQueueItem,
  GetDeviceLinkMetricsRequest,
  GetDeviceMetricsRequest,
} from "./generated/api/device.js";
import type { RequestOptions, Transport } from "./transport.js";

export { ListDevicesRequest_OrderBy as DeviceOrder } from "./generated/api/device.js";
export type {
  Device,
  DeviceActivation,
  DeviceKeys,
  GetDeviceLinkMetricsResponse,
  GetDeviceMetricsResponse,
  GetDeviceResponse,
} from "./generated/api/device.js";

export function deviceClient(transport: Transport) {
  const devices = transport.client(DeviceServiceClient);
  return (token: string) => ({
    listDevices: (
      input: Partial<ListDevicesRequest>,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        devices.list.bind(devices),
        ListDevicesRequest.create(input),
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
    createDevice: (device: Device, options: RequestOptions = {}) =>
      transport.unary(
        devices.create.bind(devices),
        { device },
        "write",
        options,
        token,
        "resource",
        "createDevice",
      ),
    updateDevice: (device: Device, options: RequestOptions = {}) =>
      transport.unary(
        devices.update.bind(devices),
        { device },
        "write",
        options,
        token,
      ),
    deleteDevice: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.delete.bind(devices),
        { devEui },
        "write",
        options,
        token,
      ),
    createDeviceKeys: (deviceKeys: DeviceKeys, options: RequestOptions = {}) =>
      transport.unary(
        devices.createKeys.bind(devices),
        { deviceKeys },
        "write",
        options,
        token,
        "resource",
        "createDeviceKeys",
      ),
    getDeviceKeys: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.getKeys.bind(devices),
        { devEui },
        "read",
        options,
        token,
      ),
    updateDeviceKeys: (deviceKeys: DeviceKeys, options: RequestOptions = {}) =>
      transport.unary(
        devices.updateKeys.bind(devices),
        { deviceKeys },
        "write",
        options,
        token,
      ),
    deleteDeviceKeys: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.deleteKeys.bind(devices),
        { devEui },
        "write",
        options,
        token,
      ),
    resetDeviceNonces: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.flushDevNonces.bind(devices),
        { devEui },
        "write",
        options,
        token,
      ),
    activateDevice: (
      deviceActivation: DeviceActivation,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        devices.activate.bind(devices),
        { deviceActivation },
        "write",
        options,
        token,
      ),
    deactivateDevice: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.deactivate.bind(devices),
        { devEui },
        "write",
        options,
        token,
      ),
    getDeviceActivation: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.getActivation.bind(devices),
        { devEui },
        "read",
        options,
        token,
      ),
    randomDeviceAddress: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.getRandomDevAddr.bind(devices),
        { devEui, tenantId: "" },
        "read",
        options,
        token,
      ),
    enqueueDeviceDownlink: (
      queueItem: DeviceQueueItem,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        devices.enqueue.bind(devices),
        { queueItem, flushQueue: false },
        "write",
        options,
        token,
      ),
    listDeviceQueue: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.getQueue.bind(devices),
        { devEui, countOnly: false },
        "read",
        options,
        token,
      ),
    deleteDeviceQueueItem: (
      devEui: string,
      id: string,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        devices.deleteQueueItem.bind(devices),
        { devEui, id },
        "write",
        options,
        token,
      ),
    nextDeviceDownlinkCounter: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.getNextFCntDown.bind(devices),
        { devEui },
        "read",
        options,
        token,
      ),
    flushDeviceQueue: (devEui: string, options: RequestOptions = {}) =>
      transport.unary(
        devices.flushQueue.bind(devices),
        { devEui },
        "write",
        options,
        token,
      ),
    /** Profile measurements over a window (DeviceAccess/Read). */
    getDeviceMetrics: (
      input: GetDeviceMetricsRequest,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        devices.getMetrics.bind(devices),
        input,
        "read",
        options,
        token,
      ),
    /** Packets, RSSI, SNR and errors over a window (DeviceAccess/Read). */
    getDeviceLinkMetrics: (
      input: GetDeviceLinkMetricsRequest,
      options: RequestOptions = {},
    ) =>
      transport.unary(
        devices.getLinkMetrics.bind(devices),
        input,
        "read",
        options,
        token,
      ),
  });
}
