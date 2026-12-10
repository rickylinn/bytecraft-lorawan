// Tabbed editor for a tenant or global device profile (create, edit or
// read-only). Field names, ranges and conditions follow the pinned v4.20.2
// proto and ChirpStack's own form; the wording and layout are Bytecraft's.
// Editing sends only changed fields, so nothing hidden is reset (ADR 049).
// The codec script is text: Bytecraft never runs it.
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import {
  codecRuntimes,
  deviceProfileInput,
  macVersions,
  measurementKinds,
  regParamsRevisions,
  regions,
} from "@bytecraft/shared";
import type {
  DeviceProfileDetail,
  DeviceProfileInput,
} from "@bytecraft/shared";
import {
  CircleAlert,
  LoaderCircle,
  Plus,
  RadioTower,
  Trash2,
  WandSparkles,
} from "lucide-react";
import { useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import type { FieldErrors, Path, UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { adrAlgorithmsQuery, regionQuery, regionsQuery } from "@/lib/queries";
import { Field, ToggleRow, describedBy } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import {
  ackOffsetLabels,
  bucketSizeLabels,
  cadPeriodicityLabels,
  codecLabels,
  entries,
  macVersionLabels,
  measurementKindLabels,
  pingSlotLabels,
  regionLabels,
  relayActivationLabels,
  revisionLabels,
  smartEnableLabels,
  ts003Labels,
  ts004Labels,
  ts005Labels,
} from "./options";

const oneOf = <T extends readonly string[]>(values: T, message: string) =>
  z.string().refine((value) => values.includes(value), message);

const unique = (keys: string[]) =>
  new Set(keys.map((key) => key.trim())).size === keys.length;

const profileForm = deviceProfileInput
  .omit({
    region: true,
    macVersion: true,
    regParamsRevision: true,
    tags: true,
    measurements: true,
  })
  .extend({
    region: oneOf(regions, "Select a region."),
    macVersion: oneOf(macVersions, "Select the device's LoRaWAN version."),
    regParamsRevision: oneOf(
      regParamsRevisions,
      "Select the regional parameters revision.",
    ),
    tags: z
      .array(
        z.object({
          key: z.string().trim().min(1, "Enter a key.").max(100),
          value: z.string().max(255, "Use at most 255 characters."),
        }),
      )
      .max(50, "At most 50 tags.")
      .refine(
        (list) => unique(list.map((tag) => tag.key)),
        "Tag keys must be unique.",
      ),
    measurements: z
      .array(
        z.object({
          key: z
            .string()
            .trim()
            .min(1, "Enter the decoded field key.")
            .max(100),
          name: z.string().max(100, "Use at most 100 characters."),
          kind: z.enum(measurementKinds),
        }),
      )
      .max(100, "At most 100 measurements.")
      .refine(
        (list) => unique(list.map((item) => item.key)),
        "Measurement keys must be unique.",
      ),
  });
type ProfileForm = z.infer<typeof profileForm>;

/**
 * Values for a new profile: ChirpStack's own form starts from the same
 * non-radio values. Region, LoRaWAN version and revision must be chosen;
 * radio parameters are never guessed (UI_SPEC).
 */
const blank: ProfileForm = {
  name: "",
  description: "",
  region: "",
  regionConfigId: "",
  macVersion: "",
  regParamsRevision: "",
  adrAlgorithmId: "default",
  payloadCodecRuntime: "NONE",
  payloadCodecScript: "",
  flushQueueOnActivate: true,
  uplinkInterval: 3600,
  deviceStatusReqInterval: 1,
  supportsOtaa: true,
  supportsClassB: false,
  supportsClassC: false,
  classBTimeout: 0,
  classBPingSlotPeriodicity: 0,
  classBPingSlotDr: 0,
  classBPingSlotFreq: 0,
  classBDownlinkOnly: false,
  classCTimeout: 0,
  abpRx1Delay: 0,
  abpRx1DrOffset: 0,
  abpRx2Dr: 0,
  abpRx2Freq: 0,
  tags: [],
  measurements: [],
  autoDetectMeasurements: true,
  isRelay: false,
  isRelayEd: false,
  relayEdRelayOnly: false,
  relayEnabled: false,
  relayCadPeriodicity: "SEC_1",
  relayDefaultChannelIndex: 0,
  relaySecondChannelFreq: 0,
  relaySecondChannelDr: 0,
  relaySecondChannelAckOffset: "KHZ_0",
  relayEdActivationMode: "DISABLE_RELAY_MODE",
  relayEdSmartEnableLevel: 0,
  relayEdBackOff: 0,
  relayEdUplinkLimitBucketSize: 0,
  relayEdUplinkLimitReloadRate: 0,
  relayJoinReqLimitReloadRate: 0,
  relayNotifyLimitReloadRate: 0,
  relayGlobalUplinkLimitReloadRate: 0,
  relayOverallLimitReloadRate: 0,
  relayJoinReqLimitBucketSize: 0,
  relayNotifyLimitBucketSize: 0,
  relayGlobalUplinkLimitBucketSize: 0,
  relayOverallLimitBucketSize: 0,
  allowRoaming: false,
  rx1Delay: 0,
  appLayerParams: {
    ts003Version: "TS003_NOT_IMPLEMENTED",
    ts003FPort: 202,
    ts004Version: "TS004_NOT_IMPLEMENTED",
    ts004FPort: 201,
    ts005Version: "TS005_NOT_IMPLEMENTED",
    ts005FPort: 200,
  },
  supportedUplinkDataRates: [],
};

const CODEC_TEMPLATE = `// Runs inside ChirpStack, never in Bytecraft.
// Decode an uplink: input.bytes (number[]), input.fPort, input.variables.
function decodeUplink(input) {
  return { data: {} };
}

// Encode a downlink: input.data is the object to send.
function encodeDownlink(input) {
  return { fPort: 1, bytes: [] };
}
`;

function fromProfile(profile: DeviceProfileDetail): ProfileForm {
  return {
    ...blank,
    ...Object.fromEntries(
      Object.keys(blank).map((key) => [
        key,
        profile[key as keyof DeviceProfileInput],
      ]),
    ),
    appLayerParams: { ...profile.appLayerParams },
    supportedUplinkDataRates: [...profile.supportedUplinkDataRates],
    tags: Object.entries(profile.tags).map(([key, value]) => ({ key, value })),
    measurements: Object.entries(profile.measurements).map(
      ([key, measurement]) => ({ key, ...measurement }),
    ),
  } as ProfileForm;
}

/** Contract body from validated form values. */
export function toInput(values: ProfileForm): DeviceProfileInput {
  return {
    ...values,
    name: values.name.trim(),
    region: values.region as DeviceProfileInput["region"],
    macVersion: values.macVersion as DeviceProfileInput["macVersion"],
    regParamsRevision:
      values.regParamsRevision as DeviceProfileInput["regParamsRevision"],
    supportedUplinkDataRates: [...values.supportedUplinkDataRates].sort(
      (a, b) => a - b,
    ),
    tags: Object.fromEntries(
      values.tags.map((tag) => [tag.key.trim(), tag.value]),
    ),
    measurements: Object.fromEntries(
      values.measurements.map((item) => [
        item.key.trim(),
        { name: item.name, kind: item.kind },
      ]),
    ),
  };
}

/** Only the fields whose value differs from the stored profile (ADR 049). */
export function changedFields(
  next: DeviceProfileInput,
  stored: DeviceProfileInput,
): Partial<DeviceProfileInput> {
  return Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) =>
        JSON.stringify(value) !==
        JSON.stringify(stored[key as keyof DeviceProfileInput]),
    ),
  ) as Partial<DeviceProfileInput>;
}

type Tab =
  | "general"
  | "join"
  | "classes"
  | "codec"
  | "relay"
  | "measurements"
  | "tags"
  | "app-layer";

const TAB_FIELDS: Record<Tab, (keyof ProfileForm)[]> = {
  general: [
    "name",
    "description",
    "region",
    "regionConfigId",
    "macVersion",
    "regParamsRevision",
    "adrAlgorithmId",
    "uplinkInterval",
    "deviceStatusReqInterval",
    "flushQueueOnActivate",
    "allowRoaming",
    "rx1Delay",
    "supportedUplinkDataRates",
  ],
  join: [
    "supportsOtaa",
    "abpRx1Delay",
    "abpRx1DrOffset",
    "abpRx2Dr",
    "abpRx2Freq",
  ],
  classes: [
    "supportsClassB",
    "classBTimeout",
    "classBPingSlotPeriodicity",
    "classBPingSlotDr",
    "classBPingSlotFreq",
    "classBDownlinkOnly",
    "supportsClassC",
    "classCTimeout",
  ],
  codec: ["payloadCodecRuntime", "payloadCodecScript"],
  relay: [
    "isRelay",
    "isRelayEd",
    "relayEdRelayOnly",
    "relayEnabled",
    "relayCadPeriodicity",
    "relayDefaultChannelIndex",
    "relaySecondChannelFreq",
    "relaySecondChannelDr",
    "relaySecondChannelAckOffset",
    "relayEdActivationMode",
    "relayEdSmartEnableLevel",
    "relayEdBackOff",
    "relayEdUplinkLimitBucketSize",
    "relayEdUplinkLimitReloadRate",
    "relayJoinReqLimitReloadRate",
    "relayNotifyLimitReloadRate",
    "relayGlobalUplinkLimitReloadRate",
    "relayOverallLimitReloadRate",
    "relayJoinReqLimitBucketSize",
    "relayNotifyLimitBucketSize",
    "relayGlobalUplinkLimitBucketSize",
    "relayOverallLimitBucketSize",
  ],
  measurements: ["autoDetectMeasurements", "measurements"],
  tags: ["tags"],
  "app-layer": ["appLayerParams"],
};

const TAB_LABELS: Record<Tab, string> = {
  general: "General",
  join: "Join",
  classes: "Class B / C",
  codec: "Codec",
  relay: "Relay",
  measurements: "Measurements",
  tags: "Tags",
  "app-layer": "App layer",
};

const tabsWithErrors = (errors: FieldErrors<ProfileForm>) =>
  (Object.keys(TAB_FIELDS) as Tab[]).filter((tab) =>
    TAB_FIELDS[tab].some((field) => errors[field]),
  );

export type ProfileEditorProps = {
  profile: DeviceProfileDetail | undefined;
  readOnly: boolean;
  /** Shown above the tabs, e.g. a catalog link or permission note. */
  notice?: ReactNode;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (body: DeviceProfileInput | Partial<DeviceProfileInput>) => void;
  onCancel: () => void;
  saved: boolean;
};

export function ProfileEditor({
  profile,
  readOnly,
  notice,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
  saved,
}: ProfileEditorProps) {
  const [initial] = useState(() => (profile ? fromProfile(profile) : blank));
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileForm),
    defaultValues: initial,
  });
  const [tab, setTab] = useState<Tab>("general");
  const errors = form.formState.errors;
  const failing = tabsWithErrors(errors);

  const submit = form.handleSubmit(
    (values) => {
      const next = toInput(values);
      onSubmit(profile ? changedFields(next, toInput(initial)) : next);
    },
    (invalid) => {
      const first = tabsWithErrors(invalid)[0];
      if (first) setTab(first);
    },
  );

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="space-y-4"
    >
      {!readOnly && (
        <UnsavedChangesGuard dirty={form.formState.isDirty && !saved} />
      )}
      {notice}
      <MutationError error={error} />
      {failing.length > 0 && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>Some fields need attention</AlertTitle>
          <AlertDescription>
            Check the {failing.map((name) => TAB_LABELS[name]).join(", ")}{" "}
            {failing.length === 1 ? "tab" : "tabs"}.
          </AlertDescription>
        </Alert>
      )}
      <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
        <TabsList aria-label="Device profile sections">
          {(Object.keys(TAB_LABELS) as Tab[]).map((name) => (
            <TabsTrigger key={name} value={name}>
              {TAB_LABELS[name]}
              {failing.includes(name) && (
                <>
                  <span
                    className="size-1.5 rounded-full bg-destructive"
                    aria-hidden="true"
                  />
                  <span className="sr-only"> (has errors)</span>
                </>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* Viewers can switch tabs; every control inside is read-only. */}
        <fieldset disabled={readOnly} className="min-w-0">
          <TabsContent value="general">
            <GeneralTab form={form} />
          </TabsContent>
          <TabsContent value="join">
            <JoinTab form={form} />
          </TabsContent>
          <TabsContent value="classes">
            <ClassesTab form={form} />
          </TabsContent>
          <TabsContent value="codec">
            <CodecTab form={form} />
          </TabsContent>
          <TabsContent value="relay">
            <RelayTab form={form} />
          </TabsContent>
          <TabsContent value="measurements">
            <MeasurementsTab form={form} />
          </TabsContent>
          <TabsContent value="tags">
            <TagsTab form={form} />
          </TabsContent>
          <TabsContent value="app-layer">
            <AppLayerTab form={form} />
          </TabsContent>
        </fieldset>
      </Tabs>
      <div className="flex gap-2">
        {!readOnly && (
          <Button
            type="submit"
            disabled={pending || (Boolean(profile) && !form.formState.isDirty)}
          >
            {pending && <LoaderCircle className="animate-spin" />}
            {submitLabel}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onCancel}>
          {readOnly ? "Back" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}

// --- Building blocks ---------------------------------------------------------

type FormProps = { form: UseFormReturn<ProfileForm> };

function errorAt(form: UseFormReturn<ProfileForm>, name: Path<ProfileForm>) {
  const value = name
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        node && typeof node === "object"
          ? (node as Record<string, unknown>)[key]
          : undefined,
      form.formState.errors,
    ) as { message?: string } | undefined;
  return value?.message;
}

const fieldId = (name: string) => `dp-${name.replaceAll(".", "-")}`;

function NumberField({
  form,
  name,
  label,
  help,
  min = 0,
  max,
  unit,
}: FormProps & {
  name: Path<ProfileForm>;
  label: string;
  help?: ReactNode;
  min?: number;
  max?: number;
  unit?: string;
}) {
  const id = fieldId(name);
  const error = errorAt(form, name);
  return (
    <Field
      id={id}
      label={unit ? `${label} (${unit})` : label}
      help={help}
      error={error}
    >
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        step="1"
        min={min}
        {...(max !== undefined && { max })}
        {...describedBy(id, error, Boolean(help))}
        {...form.register(name, { valueAsNumber: true })}
      />
    </Field>
  );
}

function SelectField({
  form,
  name,
  label,
  options,
  help,
  placeholder,
  numeric = false,
  required = false,
}: FormProps & {
  name: Path<ProfileForm>;
  label: string;
  options: [string | number, string][];
  help?: ReactNode;
  placeholder?: string;
  numeric?: boolean;
  required?: boolean;
}) {
  const id = fieldId(name);
  const error = errorAt(form, name);
  return (
    <Field id={id} label={label} help={help} error={error} required={required}>
      <NativeSelect
        id={id}
        {...describedBy(id, error, Boolean(help))}
        {...form.register(name, numeric ? { valueAsNumber: true } : {})}
      >
        {placeholder !== undefined && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

function Toggle({
  form,
  name,
  label,
  description,
}: FormProps & {
  name: Path<ProfileForm>;
  label: string;
  description?: ReactNode;
}) {
  const id = fieldId(name);
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <ToggleRow
          id={id}
          label={label}
          description={description}
          control={
            <Switch
              id={id}
              checked={Boolean(field.value)}
              onCheckedChange={field.onChange}
            />
          }
        />
      )}
    />
  );
}

function Section({
  title,
  description,
  children,
  grid = true,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  grid?: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className={grid ? "grid gap-4 sm:grid-cols-2" : "space-y-3"}>
        {children}
      </CardContent>
    </Card>
  );
}

/** Region defaults and channels from ChirpStack for the chosen region. */
function useRegionDetail(form: UseFormReturn<ProfileForm>) {
  const regions = useQuery(regionsQuery);
  const [region, regionConfigId] = useWatch({
    control: form.control,
    name: ["region", "regionConfigId"],
  });
  const configs =
    regions.data?.items.filter((item) => item.region === region) ?? [];
  const configId = regionConfigId || configs[0]?.id || "";
  const detail = useQuery({
    ...regionQuery(configId),
    enabled: Boolean(configId),
  });
  return { regions, configs, configId, detail };
}

// --- Tabs --------------------------------------------------------------------

function GeneralTab({ form }: FormProps) {
  const { regions, configs, detail } = useRegionDetail(form);
  const adr = useQuery(adrAlgorithmsQuery);
  const region = useWatch({ control: form.control, name: "region" });
  const adrId = useWatch({ control: form.control, name: "adrAlgorithmId" });
  const configured = [
    ...new Set(regions.data?.items.map((item) => item.region) ?? []),
  ];
  const regionChoices: [string, string][] = configured.map((value) => [
    value,
    regionLabels[value],
  ]);
  // A stored region this server does not run is shown, never dropped.
  if (region && !configured.includes(region as never)) {
    regionChoices.push([
      region,
      `${regionLabels[region as DeviceProfileInput["region"]] ?? region} (not enabled on this server)`,
    ]);
  }
  const adrChoices: [string, string][] =
    adr.data?.items.map((item) => [item.id, item.name]) ?? [];
  if (adrId && !adrChoices.some(([id]) => id === adrId)) {
    adrChoices.push([adrId, `${adrId} (not offered by this server)`]);
  }
  const dataRates = detail.data?.uplinkDataRates;
  const regionField = form.register("region");
  const regionError = errorAt(form, "region");

  return (
    <div className="space-y-4">
      <Section title="Profile" grid={false}>
        <Field id="dp-name" label="Name" required error={errorAt(form, "name")}>
          <Input
            id="dp-name"
            maxLength={100}
            {...describedBy("dp-name", errorAt(form, "name"))}
            {...form.register("name")}
          />
        </Field>
        <Field
          id="dp-description"
          label="Description"
          error={errorAt(form, "description")}
        >
          <Textarea
            id="dp-description"
            maxLength={2000}
            {...describedBy("dp-description", errorAt(form, "description"))}
            {...form.register("description")}
          />
        </Field>
      </Section>
      <Section
        title="LoRaWAN"
        description="These must match the device firmware. Only regions enabled on this ChirpStack server are offered."
      >
        <Field
          id="dp-region"
          label="Region"
          required
          error={regionError}
          help={regions.isError ? "Regions could not be loaded." : undefined}
        >
          <NativeSelect
            id="dp-region"
            {...describedBy("dp-region", regionError, regions.isError)}
            {...regionField}
            onChange={(event) => {
              void regionField.onChange(event);
              // Configurations belong to one region (as in ChirpStack).
              form.setValue("regionConfigId", "", { shouldDirty: true });
            }}
          >
            <option value="" disabled>
              {regions.isPending ? "Loading regions…" : "Select a region"}
            </option>
            {regionChoices.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <SelectField
          form={form}
          name="regionConfigId"
          label="Region configuration"
          help="Optional. Pins the profile to one configuration when the server runs several for this region."
          options={[
            ["", "Any configuration of this region"],
            ...configs.map(
              (item) =>
                [item.id, `${item.description || item.id} (${item.id})`] as [
                  string,
                  string,
                ],
            ),
          ]}
        />
        <SelectField
          form={form}
          name="macVersion"
          label="LoRaWAN MAC version"
          required
          placeholder="Select a version"
          options={entries(macVersionLabels)}
        />
        <SelectField
          form={form}
          name="regParamsRevision"
          label="Regional parameters revision"
          required
          placeholder="Select a revision"
          options={entries(revisionLabels)}
        />
        <SelectField
          form={form}
          name="adrAlgorithmId"
          label="ADR algorithm"
          help="Adaptive data rate algorithms offered by this server."
          placeholder={adr.isPending ? "Loading…" : "Select an algorithm"}
          options={adrChoices}
        />
        <NumberField
          form={form}
          name="rx1Delay"
          label="RX1 delay"
          unit="s"
          max={15}
          help="0 uses the region's default."
        />
      </Section>
      <Section title="Behaviour">
        <NumberField
          form={form}
          name="uplinkInterval"
          label="Expected uplink interval"
          unit="s"
          help="Used to judge whether a device is active."
        />
        <NumberField
          form={form}
          name="deviceStatusReqInterval"
          label="Device-status requests per day"
          help="0 disables battery and margin requests."
        />
        <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
          <Toggle
            form={form}
            name="flushQueueOnActivate"
            label="Flush queue on activation"
            description="Drop queued downlinks when a device (re)joins."
          />
          <Toggle
            form={form}
            name="allowRoaming"
            label="Allow roaming"
            description="Permit passive roaming for devices of this profile."
          />
        </div>
      </Section>
      <Section
        title="Supported uplink data rates"
        description="Leave all unchecked to use the region's data rates (recommended)."
        grid={false}
      >
        <Controller
          control={form.control}
          name="supportedUplinkDataRates"
          render={({ field }) => {
            const selected = field.value;
            const offered =
              dataRates ?? Array.from({ length: 16 }, (_, n) => n);
            const shown = [...new Set([...offered, ...selected])].sort(
              (a, b) => a - b,
            );
            return (
              <div
                role="group"
                aria-label="Supported uplink data rates"
                className="flex flex-wrap gap-2"
              >
                {shown.map((rate) => {
                  const id = `dp-dr-${rate}`;
                  const unsupported = Boolean(
                    dataRates && !dataRates.includes(rate),
                  );
                  return (
                    <label
                      key={rate}
                      htmlFor={id}
                      className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm"
                    >
                      <Checkbox
                        id={id}
                        checked={selected.includes(rate)}
                        onCheckedChange={(checked) =>
                          field.onChange(
                            checked
                              ? [...selected, rate]
                              : selected.filter((value) => value !== rate),
                          )
                        }
                      />
                      DR{rate}
                      {unsupported && (
                        <span className="text-xs text-destructive">
                          (no uplink channel)
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            );
          }}
        />
        {!dataRates && (
          <p className="text-xs text-muted-foreground">
            Select a region to see the data rates its channels use.
          </p>
        )}
        {errorAt(form, "supportedUplinkDataRates") && (
          <p className="text-xs text-destructive">
            {errorAt(form, "supportedUplinkDataRates")}
          </p>
        )}
      </Section>
    </div>
  );
}

/** Fills radio fields from the region ChirpStack runs, on request only. */
function RegionDefaultsButton({
  form,
  fields,
}: FormProps & {
  fields: Partial<
    Record<
      | "abpRx1Delay"
      | "abpRx1DrOffset"
      | "abpRx2Dr"
      | "abpRx2Freq"
      | "classBPingSlotDr"
      | "classBPingSlotFreq",
      | "rx1Delay"
      | "rx1DrOffset"
      | "rx2Dr"
      | "rx2Frequency"
      | "classBPingSlotDr"
      | "classBPingSlotFrequency"
    >
  >;
}) {
  const { configId, detail } = useRegionDetail(form);
  const data = detail.data;
  return (
    <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!data}
        onClick={() => {
          if (!data) return;
          for (const [field, source] of Object.entries(fields)) {
            form.setValue(field as Path<ProfileForm>, data[source], {
              shouldDirty: true,
              shouldValidate: true,
            });
          }
        }}
      >
        <WandSparkles /> Use region defaults
      </Button>
      <span className="text-xs text-muted-foreground">
        {data
          ? `From ChirpStack's ${data.description || configId} configuration.`
          : "Select a region enabled on this server first."}
      </span>
    </div>
  );
}

function JoinTab({ form }: FormProps) {
  const otaa = useWatch({ control: form.control, name: "supportsOtaa" });
  return (
    <div className="space-y-4">
      <Section title="Activation" grid={false}>
        <Toggle
          form={form}
          name="supportsOtaa"
          label="Over-the-air activation (OTAA)"
          description="Off means activation by personalisation (ABP): session keys are set per device and these receive windows apply."
        />
      </Section>
      {!otaa && (
        <Section
          title="ABP receive windows"
          description="Must match the device firmware; ChirpStack cannot negotiate them for ABP devices."
        >
          <NumberField
            form={form}
            name="abpRx1Delay"
            label="RX1 delay"
            unit="s"
            max={15}
          />
          <NumberField
            form={form}
            name="abpRx1DrOffset"
            label="RX1 data-rate offset"
            max={15}
          />
          <NumberField
            form={form}
            name="abpRx2Dr"
            label="RX2 data rate"
            max={15}
          />
          <NumberField
            form={form}
            name="abpRx2Freq"
            label="RX2 frequency"
            unit="Hz"
          />
          <RegionDefaultsButton
            form={form}
            fields={{
              abpRx1Delay: "rx1Delay",
              abpRx1DrOffset: "rx1DrOffset",
              abpRx2Dr: "rx2Dr",
              abpRx2Freq: "rx2Frequency",
            }}
          />
        </Section>
      )}
    </div>
  );
}

function ClassesTab({ form }: FormProps) {
  const [classB, classC] = useWatch({
    control: form.control,
    name: ["supportsClassB", "supportsClassC"],
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Every device supports Class A. Enable B or C only if the firmware does.
      </p>
      <Section title="Class B (beacon-synchronised ping slots)">
        <div className="sm:col-span-2">
          <Toggle form={form} name="supportsClassB" label="Supports Class B" />
        </div>
        {classB && (
          <>
            <NumberField
              form={form}
              name="classBTimeout"
              label="Confirmed downlink timeout"
              unit="s"
            />
            <SelectField
              form={form}
              name="classBPingSlotPeriodicity"
              label="Ping-slot periodicity"
              numeric
              options={pingSlotLabels.map((text, n) => [n, text])}
            />
            <NumberField
              form={form}
              name="classBPingSlotDr"
              label="Ping-slot data rate"
              max={15}
            />
            <NumberField
              form={form}
              name="classBPingSlotFreq"
              label="Ping-slot frequency"
              unit="Hz"
              help="0 lets ChirpStack use the region's channel plan."
            />
            <div className="sm:col-span-2">
              <Toggle
                form={form}
                name="classBDownlinkOnly"
                label="Class B downlinks only"
                description="Send downlinks only in ping slots, never in Class A windows."
              />
            </div>
            <RegionDefaultsButton
              form={form}
              fields={{
                classBPingSlotDr: "classBPingSlotDr",
                classBPingSlotFreq: "classBPingSlotFrequency",
              }}
            />
          </>
        )}
      </Section>
      <Section title="Class C (continuously listening)">
        <div className="sm:col-span-2">
          <Toggle form={form} name="supportsClassC" label="Supports Class C" />
        </div>
        {classC && (
          <NumberField
            form={form}
            name="classCTimeout"
            label="Confirmed downlink timeout"
            unit="s"
          />
        )}
      </Section>
    </div>
  );
}

function CodecTab({ form }: FormProps) {
  const [runtime, script] = useWatch({
    control: form.control,
    name: ["payloadCodecRuntime", "payloadCodecScript"],
  });
  const error = errorAt(form, "payloadCodecScript");
  const bytes = new TextEncoder().encode(script).length;
  /** Tab inserts two spaces instead of leaving the editor. */
  const indent = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab" || event.shiftKey) return;
    event.preventDefault();
    const target = event.currentTarget;
    const { selectionStart: start, selectionEnd: end, value } = target;
    form.setValue(
      "payloadCodecScript",
      `${value.slice(0, start)}  ${value.slice(end)}`,
      { shouldDirty: true },
    );
    requestAnimationFrame(() => {
      target.selectionStart = target.selectionEnd = start + 2;
    });
  };
  return (
    <div className="space-y-4">
      <Section title="Payload codec" grid={false}>
        <SelectField
          form={form}
          name="payloadCodecRuntime"
          label="Codec"
          options={codecRuntimes.map((value) => [value, codecLabels[value]])}
          help="ChirpStack decodes uplinks and encodes downlinks with it."
        />
        {runtime === "JS" && (
          <>
            <Alert>
              <RadioTower />
              <AlertTitle>Runs in ChirpStack only</AlertTitle>
              <AlertDescription>
                Bytecraft stores this script as text and sends it to ChirpStack.
                It is never executed in your browser or by Bytecraft; syntax
                errors appear when ChirpStack runs it.
              </AlertDescription>
            </Alert>
            <Field
              id="dp-payloadCodecScript"
              label="Codec functions (JavaScript)"
              error={error}
              help={`${script.split("\n").length} lines · ${(bytes / 1024).toFixed(1)} KiB of 256 KiB`}
            >
              <Textarea
                id="dp-payloadCodecScript"
                rows={20}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                wrap="off"
                className="font-mono text-xs leading-5"
                onKeyDown={indent}
                {...describedBy("dp-payloadCodecScript", error, true)}
                {...form.register("payloadCodecScript")}
              />
            </Field>
            {!script.trim() && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  form.setValue("payloadCodecScript", CODEC_TEMPLATE, {
                    shouldDirty: true,
                  })
                }
              >
                <Plus /> Insert function skeleton
              </Button>
            )}
          </>
        )}
        {runtime !== "JS" && script && (
          <p className="text-xs text-muted-foreground">
            A stored JavaScript codec is kept but unused while another codec is
            selected.
          </p>
        )}
      </Section>
    </div>
  );
}

function RelayTab({ form }: FormProps) {
  const [relay, relayEd] = useWatch({
    control: form.control,
    name: ["isRelay", "isRelayEd"],
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        LoRaWAN relay (TS011). Leave both off unless the firmware implements it.
      </p>
      <Section title="Role">
        <Toggle form={form} name="isRelay" label="Device is a relay" />
        <Toggle form={form} name="isRelayEd" label="Relay-capable end device" />
        {relay && (
          <Toggle form={form} name="relayEnabled" label="Relay enabled" />
        )}
        {relayEd && (
          <Toggle
            form={form}
            name="relayEdRelayOnly"
            label="Use the relay only"
            description="The end device sends only through a relay."
          />
        )}
      </Section>
      {(relay || relayEd) && (
        <Section title="Channels">
          <SelectField
            form={form}
            name="relayDefaultChannelIndex"
            label="Default channel index"
            numeric
            options={[
              [0, "0"],
              [1, "1"],
            ]}
          />
          <NumberField
            form={form}
            name="relaySecondChannelFreq"
            label="Second channel frequency"
            unit="Hz"
            help="0 disables the second channel."
          />
          <NumberField
            form={form}
            name="relaySecondChannelDr"
            label="Second channel data rate"
            max={15}
          />
          <SelectField
            form={form}
            name="relaySecondChannelAckOffset"
            label="Second channel ACK offset"
            options={entries(ackOffsetLabels)}
          />
          {relay && (
            <SelectField
              form={form}
              name="relayCadPeriodicity"
              label="CAD periodicity"
              options={entries(cadPeriodicityLabels)}
            />
          )}
        </Section>
      )}
      {relayEd && (
        <Section title="End-device settings">
          <SelectField
            form={form}
            name="relayEdActivationMode"
            label="Activation mode"
            options={entries(relayActivationLabels)}
          />
          <SelectField
            form={form}
            name="relayEdSmartEnableLevel"
            label="Smart enable level"
            numeric
            options={smartEnableLabels.map((text, n) => [n, text])}
          />
          <NumberField
            form={form}
            name="relayEdBackOff"
            label="Back-off"
            max={63}
          />
          <SelectField
            form={form}
            name="relayEdUplinkLimitBucketSize"
            label="Uplink limit bucket size"
            numeric
            options={bucketSizeLabels.map((text, n) => [n, text])}
          />
          <NumberField
            form={form}
            name="relayEdUplinkLimitReloadRate"
            label="Uplink limit reload rate"
            max={63}
          />
        </Section>
      )}
      {relay && (
        <Section
          title="Relay limits"
          description="Token buckets that bound what the relay forwards."
        >
          {(
            [
              ["JoinReq", "Join-request"],
              ["Notify", "Notify"],
              ["GlobalUplink", "Global uplink"],
              ["Overall", "Overall"],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="contents">
              <SelectField
                form={form}
                name={`relay${key}LimitBucketSize`}
                label={`${label} bucket size`}
                numeric
                options={bucketSizeLabels.map((text, n) => [n, text])}
              />
              <NumberField
                form={form}
                name={`relay${key}LimitReloadRate`}
                label={`${label} reload rate`}
                max={127}
              />
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}

function KeyRowError({
  id,
  message,
}: {
  id: string;
  message?: string | undefined;
}) {
  return message ? (
    <p id={`${id}-error`} className="mt-1 text-xs text-destructive">
      {message}
    </p>
  ) : null;
}

function MeasurementsTab({ form }: FormProps) {
  const rows = useFieldArray({ control: form.control, name: "measurements" });
  const errors = form.formState.errors.measurements;
  return (
    <div className="space-y-4">
      <Section title="Detection" grid={false}>
        <Toggle
          form={form}
          name="autoDetectMeasurements"
          label="Detect measurement keys automatically"
          description="ChirpStack adds keys it finds in decoded payloads to this list."
        />
      </Section>
      <Section
        title="Measurements"
        description="Decoded payload keys ChirpStack stores as device metrics."
        grid={false}
      >
        {rows.fields.length > 0 && (
          <div className="hidden grid-cols-[1fr_1fr_10rem_auto] gap-2 text-xs font-medium text-muted-foreground sm:grid">
            <span>Key</span>
            <span>Name</span>
            <span>Kind</span>
            <span className="w-9" />
          </div>
        )}
        {rows.fields.map((row, index) => {
          const keyId = `dp-measurement-key-${index}`;
          const nameId = `dp-measurement-name-${index}`;
          const kindId = `dp-measurement-kind-${index}`;
          const keyError = errors?.[index]?.key?.message;
          return (
            <div
              key={row.id}
              className="grid gap-2 sm:grid-cols-[1fr_1fr_10rem_auto] sm:items-start"
            >
              <div>
                <label htmlFor={keyId} className="sr-only">
                  Measurement {index + 1} key
                </label>
                <Input
                  id={keyId}
                  placeholder="temperature"
                  className="font-mono"
                  {...describedBy(keyId, keyError)}
                  {...form.register(`measurements.${index}.key`)}
                />
                <KeyRowError id={keyId} message={keyError} />
              </div>
              <div>
                <label htmlFor={nameId} className="sr-only">
                  Measurement {index + 1} name
                </label>
                <Input
                  id={nameId}
                  placeholder="Temperature"
                  {...form.register(`measurements.${index}.name`)}
                />
              </div>
              <div>
                <label htmlFor={kindId} className="sr-only">
                  Measurement {index + 1} kind
                </label>
                <NativeSelect
                  id={kindId}
                  {...form.register(`measurements.${index}.kind`)}
                >
                  {entries(measurementKindLabels).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => rows.remove(index)}
              >
                <Trash2 />
                <span className="sr-only">Remove measurement {index + 1}</span>
              </Button>
            </div>
          );
        })}
        {errors?.root?.message && (
          <p className="text-xs text-destructive">{errors.root.message}</p>
        )}
        {rows.fields.length === 0 && (
          <p className="text-sm text-muted-foreground">No measurements.</p>
        )}
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={rows.fields.length >= 100}
            onClick={() => rows.append({ key: "", name: "", kind: "GAUGE" })}
          >
            <Plus /> Add measurement
          </Button>
        </div>
      </Section>
    </div>
  );
}

function TagsTab({ form }: FormProps) {
  const rows = useFieldArray({ control: form.control, name: "tags" });
  const errors = form.formState.errors.tags;
  return (
    <Section
      title="Tags"
      description="Key-value labels ChirpStack adds to events of devices with this profile."
      grid={false}
    >
      {rows.fields.map((row, index) => {
        const keyId = `dp-tag-key-${index}`;
        const valueId = `dp-tag-value-${index}`;
        const keyError = errors?.[index]?.key?.message;
        const valueError = errors?.[index]?.value?.message;
        return (
          <div
            key={row.id}
            className="grid grid-cols-[1fr_1fr_auto] items-start gap-2"
          >
            <div>
              <label htmlFor={keyId} className="sr-only">
                Tag {index + 1} key
              </label>
              <Input
                id={keyId}
                placeholder="Key"
                {...describedBy(keyId, keyError)}
                {...form.register(`tags.${index}.key`)}
              />
              <KeyRowError id={keyId} message={keyError} />
            </div>
            <div>
              <label htmlFor={valueId} className="sr-only">
                Tag {index + 1} value
              </label>
              <Input
                id={valueId}
                placeholder="Value"
                {...describedBy(valueId, valueError)}
                {...form.register(`tags.${index}.value`)}
              />
              <KeyRowError id={valueId} message={valueError} />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => rows.remove(index)}
            >
              <Trash2 />
              <span className="sr-only">Remove tag {index + 1}</span>
            </Button>
          </div>
        );
      })}
      {errors?.root?.message && (
        <p className="text-xs text-destructive">{errors.root.message}</p>
      )}
      {rows.fields.length === 0 && (
        <p className="text-sm text-muted-foreground">No tags.</p>
      )}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.fields.length >= 50}
          onClick={() => rows.append({ key: "", value: "" })}
        >
          <Plus /> Add tag
        </Button>
      </div>
    </Section>
  );
}

function AppLayerTab({ form }: FormProps) {
  const app = useWatch({ control: form.control, name: "appLayerParams" });
  const rows = [
    ["ts003", "Clock synchronisation (TS003)", ts003Labels],
    ["ts004", "Fragmented data block transport (TS004)", ts004Labels],
    ["ts005", "Remote multicast setup (TS005)", ts005Labels],
  ] as const;
  return (
    <Section
      title="Application layer packages"
      description="Packages the firmware implements, used by ChirpStack for clock sync and FUOTA."
    >
      {rows.map(([key, label, labels]) => {
        const version = app[`${key}Version`];
        return (
          <div key={key} className="contents">
            <SelectField
              form={form}
              name={`appLayerParams.${key}Version`}
              label={label}
              options={entries(labels as Record<string, string>)}
            />
            {version.endsWith("NOT_IMPLEMENTED") ? (
              <div className="hidden sm:block" />
            ) : (
              <NumberField
                form={form}
                name={`appLayerParams.${key}FPort`}
                label={`${label.split(" (")[0]} fPort`}
                min={1}
                max={255}
              />
            )}
          </div>
        );
      })}
    </Section>
  );
}
