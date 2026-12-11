// Application and integration mapping between the pinned v4.20.2 protobuf
// shapes and the ByteCraft contract. Integration credentials only ever flow
// towards ChirpStack: reads report whether each is set, never its value
// (ADR 055). Updates start from the stored message, so nothing ByteCraft
// does not send is reset.
import {
  Encoding,
  InfluxDbPrecision,
  InfluxDbVersion,
} from "@bytecraft/chirpstack-client";
import type {
  GetApplicationResponse,
  IntegrationMessages,
  IntegrationName,
  ListApplicationDeviceProfilesResponse,
  ListApplicationDeviceTagsResponse,
  ListApplicationsResponse,
} from "@bytecraft/chirpstack-client";
import {
  applicationDetail,
  applicationList,
  applicationUsage,
  integrationDetail,
} from "@bytecraft/shared";
import type {
  ApplicationDetail,
  ApplicationList,
  ApplicationUsage,
  IntegrationDetail,
  IntegrationKind,
} from "@bytecraft/shared";
import { AppError } from "./http/errors.ts";

type Page = { limit: number; offset: number };
type Enum = Record<string | number, string | number>;
type Values = Record<string, unknown>;

const upstreamShape = (what: string) =>
  new AppError(
    502,
    "UPSTREAM_ERROR",
    `ChirpStack returned ${what} ByteCraft cannot read.`,
  );

function nameOf(values: Enum, value: number): string {
  const found = values[value];
  if (typeof found !== "string" || found === "UNRECOGNIZED") {
    throw upstreamShape("an integration");
  }
  return found;
}

function valueOf(values: Enum, name: unknown): number {
  const found = values[String(name)];
  if (typeof found !== "number") {
    throw new AppError(400, "VALIDATION_ERROR", "Unknown option value.");
  }
  return found;
}

const iso = (value: Date | undefined) => value?.toISOString() ?? null;

export function toApplicationList(
  response: ListApplicationsResponse,
  page: Page,
): ApplicationList {
  return applicationList.parse({
    items: response.result.map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      createdAt: iso(item.createdAt),
      updatedAt: iso(item.updatedAt),
    })),
    totalCount: response.totalCount,
    ...page,
  });
}

export function toApplicationDetail(
  response: GetApplicationResponse,
): ApplicationDetail {
  const application = response.application;
  if (!application) throw upstreamShape("an application");
  return applicationDetail.parse({
    id: application.id,
    tenantId: application.tenantId,
    name: application.name,
    description: application.description,
    tags: application.tags,
    measurementKeys: [...response.measurementKeys].sort(),
    createdAt: iso(response.createdAt),
    updatedAt: iso(response.updatedAt),
  });
}

export function toApplicationUsage(
  profiles: ListApplicationDeviceProfilesResponse,
  tags: ListApplicationDeviceTagsResponse,
): ApplicationUsage {
  return applicationUsage.parse({
    deviceProfiles: profiles.result.map((item) => ({
      id: item.id,
      name: item.name,
    })),
    deviceTags: tags.result.map((item) => ({
      key: item.key,
      values: [...item.values].sort(),
    })),
  });
}

/**
 * Per kind: the returnable fields, the credential fields, and how to write a
 * message from a stored base plus validated changes.
 */
type Codec<K extends IntegrationName> = {
  config: (message: IntegrationMessages[K]) => Values;
  secrets: (message: IntegrationMessages[K]) => Record<string, boolean>;
  write: (
    base: IntegrationMessages[K],
    config: Values,
    secrets: Values,
  ) => IntegrationMessages[K];
};

const set = (value: string) => value !== "";
/** A sent credential replaces the stored one; an omitted one is kept. */
const keep = (secrets: Values, key: string, stored: string) =>
  typeof secrets[key] === "string" ? (secrets[key] as string) : stored;
const str = (config: Values, key: string, stored: string) =>
  typeof config[key] === "string" ? (config[key] as string) : stored;
const encodingOf = (config: Values, stored: Encoding) =>
  config.encoding === undefined ? stored : valueOf(Encoding, config.encoding);

// Existing upstream configs may embed credentials in URL authority or query.
function publicEndpoint(value: string) {
  return value
    .replace(/^(\s*https?:\/\/)[^/?#\s]*@/i, "$1")
    .replace(/[?#].*$/, "");
}

const codecs: { [K in IntegrationName]: Codec<K> } = {
  http: {
    config: (m) => ({
      encoding: nameOf(Encoding, m.encoding),
      eventEndpointUrl: m.eventEndpointUrl
        .split(",")
        .map(publicEndpoint)
        .join(","),
    }),
    // Header values may hold tokens: only names are returned.
    secrets: (m) =>
      Object.fromEntries(Object.keys(m.headers).map((name) => [name, true])),
    write: (base, config, secrets) => {
      let headers = base.headers;
      const sent = secrets.headers as Record<string, string | null> | undefined;
      if (sent) {
        headers = Object.fromEntries(
          Object.entries(sent).map(([name, value]) => {
            if (value !== null) return [name, value];
            if (!Object.hasOwn(base.headers, name)) {
              throw new AppError(
                400,
                "VALIDATION_ERROR",
                "Enter a value for each new header.",
              );
            }
            return [name, base.headers[name]!];
          }),
        );
      }
      return {
        ...base,
        encoding: encodingOf(config, base.encoding),
        eventEndpointUrl: str(
          config,
          "eventEndpointUrl",
          base.eventEndpointUrl,
        ),
        headers,
      };
    },
  },
  influxdb: {
    config: (m) => ({
      version: nameOf(InfluxDbVersion, m.version),
      endpoint: publicEndpoint(m.endpoint),
      db: m.db,
      username: m.username,
      retentionPolicyName: m.retentionPolicyName,
      precision: nameOf(InfluxDbPrecision, m.precision),
      organization: m.organization,
      bucket: m.bucket,
    }),
    secrets: (m) => ({ password: set(m.password), token: set(m.token) }),
    write: (base, config, secrets) => ({
      ...base,
      version:
        config.version === undefined
          ? base.version
          : valueOf(InfluxDbVersion, config.version),
      precision:
        config.precision === undefined
          ? base.precision
          : valueOf(InfluxDbPrecision, config.precision),
      endpoint: str(config, "endpoint", base.endpoint),
      db: str(config, "db", base.db),
      username: str(config, "username", base.username),
      retentionPolicyName: str(
        config,
        "retentionPolicyName",
        base.retentionPolicyName,
      ),
      organization: str(config, "organization", base.organization),
      bucket: str(config, "bucket", base.bucket),
      password: keep(secrets, "password", base.password),
      token: keep(secrets, "token", base.token),
    }),
  },
  thingsboard: {
    config: (m) => ({ server: publicEndpoint(m.server) }),
    secrets: () => ({}),
    write: (base, config) => ({
      ...base,
      server: str(config, "server", base.server),
    }),
  },
  mydevices: {
    config: (m) => ({ endpoint: publicEndpoint(m.endpoint) }),
    secrets: () => ({}),
    write: (base, config) => ({
      ...base,
      endpoint: str(config, "endpoint", base.endpoint),
    }),
  },
  "gcp-pub-sub": {
    config: (m) => ({
      encoding: nameOf(Encoding, m.encoding),
      projectId: m.projectId,
      topicName: m.topicName,
    }),
    secrets: (m) => ({ credentialsFile: set(m.credentialsFile) }),
    write: (base, config, secrets) => ({
      ...base,
      encoding: encodingOf(config, base.encoding),
      projectId: str(config, "projectId", base.projectId),
      topicName: str(config, "topicName", base.topicName),
      credentialsFile: keep(secrets, "credentialsFile", base.credentialsFile),
    }),
  },
  "aws-sns": {
    config: (m) => ({
      encoding: nameOf(Encoding, m.encoding),
      region: m.region,
      topicArn: m.topicArn,
    }),
    secrets: (m) => ({
      accessKeyId: set(m.accessKeyId),
      secretAccessKey: set(m.secretAccessKey),
    }),
    write: (base, config, secrets) => ({
      ...base,
      encoding: encodingOf(config, base.encoding),
      region: str(config, "region", base.region),
      topicArn: str(config, "topicArn", base.topicArn),
      accessKeyId: keep(secrets, "accessKeyId", base.accessKeyId),
      secretAccessKey: keep(secrets, "secretAccessKey", base.secretAccessKey),
    }),
  },
  "azure-service-bus": {
    config: (m) => ({
      encoding: nameOf(Encoding, m.encoding),
      publishName: m.publishName,
    }),
    secrets: (m) => ({ connectionString: set(m.connectionString) }),
    write: (base, config, secrets) => ({
      ...base,
      encoding: encodingOf(config, base.encoding),
      publishName: str(config, "publishName", base.publishName),
      connectionString: keep(
        secrets,
        "connectionString",
        base.connectionString,
      ),
    }),
  },
  "pilot-things": {
    config: (m) => ({ server: publicEndpoint(m.server) }),
    secrets: (m) => ({ token: set(m.token) }),
    write: (base, config, secrets) => ({
      ...base,
      server: str(config, "server", base.server),
      token: keep(secrets, "token", base.token),
    }),
  },
  ifttt: {
    config: (m) => ({
      arbitraryJson: m.arbitraryJson,
      eventPrefix: m.eventPrefix,
      uplinkValues: m.uplinkValues,
    }),
    secrets: (m) => ({ key: set(m.key) }),
    write: (base, config, secrets) => ({
      ...base,
      arbitraryJson:
        typeof config.arbitraryJson === "boolean"
          ? config.arbitraryJson
          : base.arbitraryJson,
      eventPrefix: str(config, "eventPrefix", base.eventPrefix),
      uplinkValues: Array.isArray(config.uplinkValues)
        ? (config.uplinkValues as string[]).filter((value) => value !== "")
        : base.uplinkValues,
      key: keep(secrets, "key", base.key),
    }),
  },
  blynk: {
    config: () => ({}),
    secrets: (m) => ({ token: set(m.token) }),
    write: (base, _config, secrets) => ({
      ...base,
      token: keep(secrets, "token", base.token),
    }),
  },
};

/** An all-default message of the kind, as proto3 would decode an empty one. */
export function emptyIntegration<K extends IntegrationName>(
  kind: K,
  applicationId: string,
): IntegrationMessages[K] {
  const defaults: { [N in IntegrationName]: IntegrationMessages[N] } = {
    http: { applicationId, headers: {}, encoding: 0, eventEndpointUrl: "" },
    influxdb: {
      applicationId,
      endpoint: "",
      db: "",
      username: "",
      password: "",
      retentionPolicyName: "",
      precision: 0,
      version: 0,
      token: "",
      organization: "",
      bucket: "",
    },
    thingsboard: { applicationId, server: "" },
    mydevices: { applicationId, endpoint: "" },
    "gcp-pub-sub": {
      applicationId,
      encoding: 0,
      credentialsFile: "",
      projectId: "",
      topicName: "",
    },
    "aws-sns": {
      applicationId,
      encoding: 0,
      region: "",
      accessKeyId: "",
      secretAccessKey: "",
      topicArn: "",
    },
    "azure-service-bus": {
      applicationId,
      encoding: 0,
      connectionString: "",
      publishName: "",
    },
    "pilot-things": { applicationId, server: "", token: "" },
    ifttt: {
      applicationId,
      key: "",
      uplinkValues: [],
      arbitraryJson: false,
      eventPrefix: "",
    },
    blynk: { applicationId, token: "" },
  };
  return defaults[kind];
}

export function toIntegrationDetail<K extends IntegrationName>(
  kind: K,
  message: IntegrationMessages[K] | undefined,
): IntegrationDetail {
  if (!message) throw upstreamShape("an integration");
  const codec = codecs[kind];
  return integrationDetail.parse({
    kind,
    config: codec.config(message),
    secrets: codec.secrets(message),
  });
}

export function writeIntegration<K extends IntegrationName>(
  kind: K,
  base: IntegrationMessages[K],
  config: Values,
  secrets: Values,
): IntegrationMessages[K] {
  return codecs[kind].write(base, config, secrets);
}

/** ChirpStack IntegrationKind names to ByteCraft's URL names. */
export const kindNames: Record<string, IntegrationKind> = {
  HTTP: "http",
  INFLUX_DB: "influxdb",
  THINGS_BOARD: "thingsboard",
  MY_DEVICES: "mydevices",
  GCP_PUB_SUB: "gcp-pub-sub",
  AWS_SNS: "aws-sns",
  AZURE_SERVICE_BUS: "azure-service-bus",
  PILOT_THINGS: "pilot-things",
  IFTTT: "ifttt",
  BLYNK: "blynk",
};
