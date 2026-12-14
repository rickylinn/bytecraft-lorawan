import { useQuery } from "@tanstack/react-query";
import { Library, Plus, Search, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Pager, offsetParam } from "@/components/data/Pager";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tenantAccess } from "@/lib/access";
import { profileRoute, profilesQuery, tenantQuery, useMe } from "@/lib/queries";
import { PageHeader } from "@/features/shell/PageHeader";
import { QueryFailure } from "@/features/status/states";
import { ProfileTable } from "./ProfileTable";

const PAGE_SIZE = 25;

/** Search box and pager state kept in the URL. */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const search = (params.get("q") ?? "").slice(0, 100);
  const offset = offsetParam(params);
  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };
  return { params, search, offset, update };
}

export function SearchForm({
  id,
  label,
  placeholder,
  search,
  onSearch,
}: {
  id: string;
  label: string;
  placeholder: string;
  search: string;
  onSearch: (value: string | undefined) => void;
}) {
  const [draft, setDraft] = useState(search);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(draft.trim() || undefined);
  };
  return (
    <form role="search" onSubmit={submit} className="mb-4 flex max-w-md gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input
        id={id}
        value={draft}
        maxLength={100}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Button type="submit" variant="outline">
        <Search /> Search
      </Button>
    </form>
  );
}

export function StaleNotice({ show }: { show: boolean }) {
  return show ? (
    <Alert variant="destructive" className="mb-4">
      <TriangleAlert />
      <AlertTitle>
        Refreshing failed; showing the last loaded results.
      </AlertTitle>
    </Alert>
  ) : null;
}

/** Device profiles owned by one tenant. */
export function ProfilesPage() {
  const { tenantId = "" } = useParams();
  const { data: me } = useMe();
  const tenant = useQuery(tenantQuery(tenantId));
  const { search, offset, update } = useListParams();
  const profiles = useQuery(profilesQuery(tenantId, { search, offset }));

  if (!me) return null;
  const access = tenantAccess(me, tenantId);
  const data = profiles.data;
  const tenantName = tenant.data?.name ?? "Tenant";

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Tenants", to: "/tenants" },
          { label: tenantName, to: `/tenants/${tenantId}` },
          { label: "Device profiles" },
        ]}
        title="Device profiles"
        description="Radio, activation, class and codec settings shared by devices of the same type. Stored by ChirpStack in this tenant."
        actions={
          (access.member || access.globalAdmin) && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <Link to={`/tenants/${tenantId}/device-profiles/templates`}>
                  <Library />
                  {access.deviceAdmin ? "Copy from library" : "Profile library"}
                </Link>
              </Button>
              {access.deviceAdmin && (
                <Button asChild>
                  <Link to={`/tenants/${tenantId}/device-profiles/new`}>
                    <Plus /> Add device profile
                  </Link>
                </Button>
              )}
            </div>
          )
        }
      />
      <SearchForm
        id="profile-search"
        label="Search device profiles"
        placeholder="Search by name"
        search={search}
        onSearch={(q) => update({ q, offset: undefined })}
      />
      <StaleNotice show={profiles.isError && Boolean(data)} />
      {profiles.isError && !data ? (
        <QueryFailure
          error={profiles.error}
          onRetry={() => void profiles.refetch()}
        />
      ) : (
        <>
          <ProfileTable
            label="Device profiles"
            items={data?.items}
            href={(profile) => profileRoute(tenantId, profile.id)}
          />
          {data && data.items.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {search
                ? "No device profiles match this search."
                : access.deviceAdmin
                  ? "No device profiles yet. Add one, or copy one from the profile library."
                  : "This tenant has no device profiles."}
            </p>
          )}
          {data && (
            <Pager
              offset={offset}
              limit={PAGE_SIZE}
              shown={data.items.length}
              total={data.totalCount}
              fetching={profiles.isFetching}
              onPage={(next) =>
                update({ offset: next ? String(next) : undefined })
              }
              onRefresh={() => void profiles.refetch()}
            />
          )}
        </>
      )}
    </>
  );
}
