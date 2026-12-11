// Header search over ChirpStack's GlobalSearch, which already limits results
// to what the user may open (ADR 065). Keyboard: arrows move, Enter opens,
// Escape closes.
import { useQuery } from "@tanstack/react-query";
import type { SearchResult } from "@bytecraft/shared";
import {
  AppWindow,
  Building2,
  Cpu,
  LoaderCircle,
  RadioTower,
  Search,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Input } from "@/components/ui/input";
import { isApiError } from "@/lib/api";
import { searchQuery } from "@/lib/queries";

export function resultHref(result: SearchResult) {
  const tenant = `/tenants/${result.tenantId}`;
  switch (result.kind) {
    case "tenant":
      return tenant;
    case "application":
      return `${tenant}/applications/${result.applicationId}`;
    case "device":
      return `${tenant}/applications/${result.applicationId}/devices/${result.devEui}`;
    case "gateway":
      return `${tenant}/gateways/${result.gatewayId}`;
  }
}

function describe(result: SearchResult) {
  switch (result.kind) {
    case "tenant":
      return { icon: Building2, title: result.tenantName, detail: "Tenant" };
    case "application":
      return {
        icon: AppWindow,
        title: result.applicationName,
        detail: `Application · ${result.tenantName}`,
      };
    case "device":
      return {
        icon: Cpu,
        title: result.deviceName,
        detail: `Device ${result.devEui} · ${result.applicationName}`,
      };
    case "gateway":
      return {
        icon: RadioTower,
        title: result.gatewayName,
        detail: `Gateway ${result.gatewayId} · ${result.tenantName}`,
      };
  }
}

export function GlobalSearch() {
  const navigate = useNavigate();
  const id = useId();
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const container = useRef<HTMLDivElement>(null);

  // Wait for a pause in typing before asking ChirpStack.
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim().slice(0, 100)), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const results = useQuery(searchQuery(term));
  const items = term ? (results.data?.items ?? []) : [];
  const showList = open && term.length > 0;

  const go = (result: SearchResult) => {
    setOpen(false);
    setText("");
    void navigate(resultHref(result));
  };

  return (
    <div
      ref={container}
      className="relative w-full max-w-sm"
      onBlur={(event) => {
        if (!container.current?.contains(event.relatedTarget as Node | null))
          setOpen(false);
      }}
    >
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        role="combobox"
        aria-label="Search tenants, applications, devices and gateways"
        aria-expanded={showList}
        aria-controls={`${id}-results`}
        aria-autocomplete="list"
        {...(showList &&
          items[active] && { "aria-activedescendant": `${id}-${active}` })}
        placeholder="Search name, DevEUI or gateway ID"
        maxLength={100}
        value={text}
        className="pl-8"
        onChange={(event) => {
          setText(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
          } else if (event.key === "ArrowDown" && items.length) {
            event.preventDefault();
            setOpen(true);
            setActive((index) => (index + 1) % items.length);
          } else if (event.key === "ArrowUp" && items.length) {
            event.preventDefault();
            setActive((index) => (index - 1 + items.length) % items.length);
          } else if (event.key === "Enter" && items[active]) {
            event.preventDefault();
            go(items[active]);
          }
        }}
      />
      {showList && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md">
          <ul
            id={`${id}-results`}
            role="listbox"
            aria-label="Search results"
            className="max-h-80 overflow-auto py-1"
          >
            {items.map((result, index) => {
              const { icon: Icon, title, detail } = describe(result);
              return (
                <li
                  key={resultHref(result)}
                  id={`${id}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  tabIndex={-1}
                  className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm aria-selected:bg-accent"
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => go(result)}
                >
                  <Icon
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {title || "Unnamed"}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {detail}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p
            className="border-t px-3 py-2 text-xs text-muted-foreground"
            role="status"
          >
            {results.isFetching ? (
              <span className="inline-flex items-center gap-1">
                <LoaderCircle className="size-3 animate-spin" /> Searching…
              </span>
            ) : results.isError ? (
              isApiError(results.error, 0) ? (
                "Bytecraft could not be reached."
              ) : (
                "Search failed. Try again."
              )
            ) : items.length === 0 ? (
              "No matches you can open."
            ) : (
              `${items.length} ${items.length === 1 ? "match" : "matches"}`
            )}
          </p>
        </div>
      )}
    </div>
  );
}
