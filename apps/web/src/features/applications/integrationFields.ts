import { influxDbPrecisions, influxDbVersions } from "@bytecraft/shared";
import type { IntegrationKind } from "@bytecraft/shared";

type Setting = {
  key: string;
  label: string;
  options?: readonly string[];
  type?: "toggle" | "payloadSlots";
  versions?: readonly string[];
};

type Credential = { key: string; label: string; removable?: boolean };

export const integrationNames: Record<IntegrationKind, string> = {
  http: "HTTP",
  influxdb: "InfluxDB",
  thingsboard: "ThingsBoard",
  mydevices: "myDevices",
  "gcp-pub-sub": "Google Cloud Pub/Sub",
  "aws-sns": "AWS SNS",
  "azure-service-bus": "Azure Service Bus",
  "pilot-things": "Pilot Things",
  ifttt: "IFTTT",
  blynk: "Blynk",
};

const encoding = {
  key: "encoding",
  label: "Payload encoding",
  options: ["JSON", "PROTOBUF"],
};
const server = { key: "server", label: "Server URL" };
const endpoint = { key: "endpoint", label: "Endpoint URL" };
const influxSqlVersions = ["INFLUXDB_1", "INFLUXDB_3"];
export const settings: Record<IntegrationKind, readonly Setting[]> = {
  http: [encoding, { key: "eventEndpointUrl", label: "Event endpoint URLs" }],
  influxdb: [
    { key: "version", label: "InfluxDB version", options: influxDbVersions },
    endpoint,
    { key: "db", label: "Database name", versions: influxSqlVersions },
    { key: "username", label: "Username", versions: ["INFLUXDB_1"] },
    {
      key: "retentionPolicyName",
      label: "Retention policy",
      versions: ["INFLUXDB_1"],
    },
    {
      key: "precision",
      label: "Timestamp precision",
      options: influxDbPrecisions,
      versions: influxSqlVersions,
    },
    { key: "organization", label: "Organization", versions: ["INFLUXDB_2"] },
    { key: "bucket", label: "Bucket", versions: ["INFLUXDB_2"] },
  ],
  thingsboard: [server],
  mydevices: [endpoint],
  "gcp-pub-sub": [
    encoding,
    { key: "projectId", label: "Project ID" },
    { key: "topicName", label: "Topic name" },
  ],
  "aws-sns": [
    encoding,
    { key: "region", label: "AWS region" },
    { key: "topicArn", label: "Topic ARN" },
  ],
  "azure-service-bus": [
    encoding,
    { key: "publishName", label: "Topic or queue name" },
  ],
  "pilot-things": [server],
  ifttt: [
    { key: "arbitraryJson", label: "Send arbitrary JSON", type: "toggle" },
    { key: "eventPrefix", label: "Event prefix" },
    { key: "uplinkValues", label: "Uplink payload key", type: "payloadSlots" },
  ],
  blynk: [],
};

export const credentials: Record<IntegrationKind, readonly Credential[]> = {
  http: [],
  influxdb: [
    { key: "password", label: "Password", removable: true },
    { key: "token", label: "API token", removable: true },
  ],
  thingsboard: [],
  mydevices: [],
  "gcp-pub-sub": [{ key: "credentialsFile", label: "Service account JSON" }],
  "aws-sns": [
    { key: "accessKeyId", label: "Access key ID" },
    { key: "secretAccessKey", label: "Secret access key" },
  ],
  "azure-service-bus": [
    { key: "connectionString", label: "Connection string" },
  ],
  "pilot-things": [{ key: "token", label: "Authentication token" }],
  ifttt: [{ key: "key", label: "Webhook key" }],
  blynk: [{ key: "token", label: "API token" }],
};

export function defaults(kind: IntegrationKind) {
  return Object.fromEntries(
    settings[kind].map((field) => [
      field.key,
      field.options?.[0] ??
        (field.type === "toggle"
          ? false
          : field.type === "payloadSlots"
            ? []
            : ""),
    ]),
  );
}
