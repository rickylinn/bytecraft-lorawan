// Button hints from the pinned v4.20.2 device profile rules. These only
// shape the UI: ChirpStack authorizes every request with the user's token.
import type { TenantAccess } from "../../lib/access";

/** What the UI offers; ADR 048 lists the upstream rules. */
export type Rights = { create: boolean; edit: boolean; remove: boolean };

export function profileRights(
  owner: string | null,
  isGlobalAdmin: boolean,
  access: TenantAccess | undefined,
  linkedProfiles: string[],
  id: string | undefined,
): Rights {
  if (owner === null) {
    return {
      create: isGlobalAdmin,
      edit: isGlobalAdmin,
      remove: isGlobalAdmin,
    };
  }
  const deviceAdmin = Boolean(access?.deviceAdmin);
  return {
    create: deviceAdmin,
    // A member linked to this profile may update it, but not delete it.
    edit: deviceAdmin || Boolean(id && linkedProfiles.includes(id)),
    remove: deviceAdmin,
  };
}
