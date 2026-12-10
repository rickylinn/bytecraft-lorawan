import type { DeviceProfileSummary } from "@bytecraft/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatTimestamp } from "@/lib/utils";
import { macVersionLabels, regionLabels, revisionLabels } from "./options";

export function ClassBadges({ profile }: { profile: DeviceProfileSummary }) {
  return (
    <span className="inline-flex gap-1" aria-label="Device classes">
      <Badge variant="secondary">A</Badge>
      {profile.supportsClassB && <Badge variant="secondary">B</Badge>}
      {profile.supportsClassC && <Badge variant="secondary">C</Badge>}
    </span>
  );
}

/** Profiles as ChirpStack lists them; `href` decides where a name links. */
export function ProfileTable({
  label,
  items,
  href,
  showCatalog = false,
  action,
}: {
  label: string;
  items: DeviceProfileSummary[] | undefined;
  href: (profile: DeviceProfileSummary) => string;
  showCatalog?: boolean;
  action?: (profile: DeviceProfileSummary) => ReactNode;
}) {
  const columns = 5 + (showCatalog ? 1 : 0) + (action ? 1 : 0);
  return (
    <Table label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          {showCatalog && <TableHead>Catalog device</TableHead>}
          <TableHead>Region</TableHead>
          <TableHead>LoRaWAN</TableHead>
          <TableHead>Activation · classes</TableHead>
          <TableHead>Updated</TableHead>
          {action && (
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {!items &&
          Array.from({ length: 4 }, (_, index) => (
            <TableRow key={index}>
              {Array.from({ length: columns }, (_, cell) => (
                <TableCell key={cell}>
                  <Skeleton className="h-4 w-24" />
                </TableCell>
              ))}
            </TableRow>
          ))}
        {items?.map((profile) => (
          <TableRow key={profile.id}>
            <TableCell className="font-medium">
              <Link to={href(profile)} className="text-primary hover:underline">
                {profile.name}
              </Link>
            </TableCell>
            {showCatalog && (
              <TableCell className="text-xs">
                {profile.deviceName ? (
                  <>
                    <span className="font-medium">{profile.vendorName}</span>{" "}
                    {profile.deviceName}
                    {profile.firmwareVersion && (
                      <span className="block text-muted-foreground">
                        Firmware {profile.firmwareVersion}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
            )}
            <TableCell>
              <Badge variant="outline">{regionLabels[profile.region]}</Badge>
            </TableCell>
            <TableCell className="text-xs">
              {macVersionLabels[profile.macVersion]}
              <span className="block text-muted-foreground">
                RP {revisionLabels[profile.regParamsRevision]}
              </span>
            </TableCell>
            <TableCell>
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge variant={profile.supportsOtaa ? "default" : "muted"}>
                  {profile.supportsOtaa ? "OTAA" : "ABP"}
                </Badge>
                <ClassBadges profile={profile} />
              </span>
            </TableCell>
            <TableCell
              className="text-xs text-muted-foreground"
              title={formatTimestamp(profile.updatedAt).title}
            >
              {formatTimestamp(profile.updatedAt).label}
            </TableCell>
            {action && (
              <TableCell className="text-right">{action(profile)}</TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
