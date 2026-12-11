import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  deviceBulkResult,
  deviceListQuery as listSchema,
} from "@bytecraft/shared";
import type { DeviceBulkResult } from "@bytecraft/shared";
import { Pager, offsetParam } from "@/components/data/Pager";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/features/shell/PageHeader";
import { PageSkeleton, QueryFailure } from "@/features/status/states";
import { api } from "@/lib/api";
import { applicationQuery, applicationUsageQuery } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { SelectionActions } from "@/features/advanced/SelectionActions";
import { confirmed, useDeviceAction } from "./DeviceAction";
import { deviceListQuery, useDeviceScope } from "./deviceQueries";

export function DevicesPage() {
  const scope = useDeviceScope();
  const [params, setParams] = useSearchParams();
  const draft = listSchema.safeParse(Object.fromEntries(params));
  const query = draft.success ? draft.data : listSchema.parse({});
  const list = useQuery(
    deviceListQuery(
      scope.listPath,
      new URLSearchParams(
        Object.entries(query).map(([key, value]) => [key, String(value)]),
      ),
    ),
  );
  const parent = useQuery(
    applicationQuery(scope.tenantId, scope.applicationId),
  );
  const usage = useQuery({
    ...applicationUsageQuery(scope.tenantId, scope.applicationId),
    enabled: parent.isSuccess,
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<DeviceBulkResult>();
  const [added, setAdded] = useState("");
  const action = useDeviceAction();

  function changePage(next: URLSearchParams) {
    setParams(next);
    setSelected([]);
    setResult(undefined);
  }

  function changeState(isDisabled: boolean) {
    const label = isDisabled
      ? "Disable selected devices"
      : "Enable selected devices";
    action.ask({
      label,
      description: `Change the state of ${selected.length} selected devices in this application. Each device has its own result.`,
      run: async () => {
        setResult(
          await api(`${scope.listPath}/bulk-state`, {
            method: "POST",
            body: { ...confirmed, devEuis: selected, isDisabled },
            schema: deviceBulkResult,
          }),
        );
        setSelected([]);
        void list.refetch();
      },
    });
  }

  return (
    <>
      <PageHeader
        title="Devices"
        crumbs={[
          {
            label: "Applications",
            to: `/tenants/${scope.tenantId}/applications`,
          },
          {
            label: parent.data?.name ?? "Application",
            to: scope.applicationHref,
          },
          { label: "Devices" },
        ]}
        actions={
          scope.canWrite && (
            <Button asChild>
              <Link to={`${scope.listHref}/new`}>Register device</Link>
            </Button>
          )
        }
      />
      {action.feedback}
      <form
        key={params.toString()}
        role="search"
        className="mb-4 grid gap-3 rounded-lg border p-4 sm:grid-cols-2 xl:grid-cols-6"
        onSubmit={(event) => {
          event.preventDefault();
          const next = new URLSearchParams();
          for (const [name, value] of new FormData(event.currentTarget)) {
            if (typeof value === "string" && value.trim())
              next.set(name, value);
          }
          changePage(next);
        }}
      >
        <Input
          name="search"
          type="search"
          aria-label="Search device names"
          placeholder="Search names"
          defaultValue={query.search}
          maxLength={100}
        />
        <NativeSelect
          name="deviceProfileId"
          aria-label="Filter by device profile"
          defaultValue={query.deviceProfileId ?? ""}
        >
          <option value="">All profiles</option>
          {query.deviceProfileId &&
            !usage.data?.deviceProfiles.some(
              (item) => item.id === query.deviceProfileId,
            ) && (
              <option value={query.deviceProfileId}>Selected profile</option>
            )}
          {usage.data?.deviceProfiles.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </NativeSelect>
        <Input
          name="tagKey"
          aria-label="Filter tag name"
          placeholder="Tag name"
          defaultValue={query.tagKey}
          maxLength={100}
        />
        <Input
          name="tagValue"
          aria-label="Filter tag value"
          placeholder="Tag value"
          defaultValue={query.tagValue}
          maxLength={255}
        />
        <NativeSelect
          name="orderBy"
          aria-label="Sort devices"
          defaultValue={query.orderBy}
        >
          <option value="name">Sort by name</option>
          <option value="devEui">Sort by DevEUI</option>
          <option value="profile">Sort by profile</option>
          <option value="lastSeenAt">Sort by last seen</option>
        </NativeSelect>
        <div className="flex gap-2">
          <Button type="submit" variant="outline">
            Apply filters
          </Button>
          {params.size > 0 && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => changePage(new URLSearchParams())}
            >
              Reset
            </Button>
          )}
        </div>
      </form>
      {result && (
        <div role="status" className="mb-4 rounded-lg border p-3 text-sm">
          {result.items.filter((item) => !item.error).length} of{" "}
          {result.items.length} updated.
          {result.items.some((item) => item.error) && (
            <ul className="mt-2 space-y-1">
              {result.items
                .filter((item) => item.error)
                .map((item) => (
                  <li key={item.devEui}>
                    {item.devEui} ·{" "}
                    {item.error === "ACCESS_DENIED"
                      ? "Access denied"
                      : "Check current state before retrying"}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
      {selected.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span>{selected.length} selected (up to 10)</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => changeState(false)}
          >
            Enable selected
          </Button>
          <Button size="sm" variant="outline" onClick={() => changeState(true)}>
            Disable selected
          </Button>
          <SelectionActions
            applicationPath={scope.listPath.replace(/\/devices$/, "")}
            devEuis={selected}
            onDone={(message) => {
              setAdded(message);
              setSelected([]);
            }}
          />
        </div>
      )}
      {added && (
        <p role="status" className="mb-3 text-sm">
          {added}
        </p>
      )}
      {list.isPending ? (
        <PageSkeleton />
      ) : list.isError ? (
        <QueryFailure error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          {list.data.items.length ? (
            <div className="overflow-hidden rounded-lg border">
              <Table label="Devices">
                <TableHeader>
                  <TableRow>
                    {scope.canWrite && (
                      <TableHead>
                        <span className="sr-only">Select devices</span>
                      </TableHead>
                    )}
                    <TableHead>Name</TableHead>
                    <TableHead>DevEUI</TableHead>
                    <TableHead>Profile</TableHead>
                    <TableHead>Last seen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.data.items.map((item) => (
                    <TableRow key={item.devEui}>
                      {scope.canWrite && (
                        <TableCell>
                          <Checkbox
                            aria-label={`Select ${item.name}`}
                            checked={selected.includes(item.devEui)}
                            disabled={
                              !selected.includes(item.devEui) &&
                              selected.length >= 10
                            }
                            onCheckedChange={(checked) =>
                              setSelected((previous) =>
                                checked
                                  ? [...previous, item.devEui]
                                  : previous.filter(
                                      (eui) => eui !== item.devEui,
                                    ),
                              )
                            }
                          />
                        </TableCell>
                      )}
                      <TableCell>
                        <Link
                          className="font-medium text-primary hover:underline"
                          to={`${scope.listHref}/${item.devEui}`}
                        >
                          {item.name}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono">{item.devEui}</TableCell>
                      <TableCell>{item.deviceProfileName}</TableCell>
                      <TableCell>
                        {item.lastSeenAt
                          ? formatTimestamp(item.lastSeenAt).label
                          : "Never seen"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="rounded-lg border p-6 text-sm text-muted-foreground">
              {query.search ||
              query.tagKey ||
              query.deviceProfileId ||
              query.offset
                ? "No devices match this page or its filters."
                : "This application has no devices."}
            </p>
          )}
          <Pager
            offset={offsetParam(params)}
            limit={list.data.limit}
            shown={list.data.items.length}
            total={list.data.totalCount}
            fetching={list.isFetching}
            onPage={(offset) => {
              const next = new URLSearchParams(params);
              next.set("offset", String(offset));
              changePage(next);
            }}
            onRefresh={() => void list.refetch()}
          />
        </>
      )}
    </>
  );
}
