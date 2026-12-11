import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

type Credential = { email: string; password: string };
type Fixture = {
  tenantA: { id: string; name: string };
  tenantB: { id: string; name: string };
  scopedApplication: { id: string; name: string };
  /** Tenant A's seeded device profile, linked to `profileAdmin`. */
  profile: { id: string; name: string };
  abpProfile: { id: string; name: string };
  foreignDevice: { devEui: string; applicationId: string; profileId: string };
  tag: string;
  users: Record<
    | "tenantAdmin"
    | "gatewayAdmin"
    | "regular"
    | "other"
    | "password"
    | "spare"
    | "scoped"
    | "scopedWriter"
    | "deviceAdmin"
    | "profileAdmin",
    Credential
  >;
};

const directory = process.env.BYTECRAFT_M1_LAB_DIR;
if (!directory) throw new Error("BYTECRAFT_M1_LAB_DIR is required.");

export const fixture = JSON.parse(
  readFileSync(`${directory}/e2e.json`, "utf8"),
) as Fixture;

export const operator: Credential = {
  email: "admin",
  password: readFileSync(`${directory}/operator`, "utf8").trim(),
};

/** Every password the suite knows; none may ever appear in a response. */
export const knownSecrets = [
  operator.password,
  ...Object.values(fixture.users).map((user) => user.password),
];

export async function signIn(page: Page, credential: Credential) {
  await page.goto("/login");
  await page.getByLabel("Email or username").fill(credential.email);
  await page.getByLabel("Password", { exact: true }).fill(credential.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function signOut(page: Page) {
  await page
    .getByRole("button", { name: /@|admin/ })
    .last()
    .click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/** Records every API response body seen by the page for leak checks. */
export function recordApiBodies(page: Page) {
  const bodies: string[] = [];
  page.on("response", async (response) => {
    if (!response.url().includes("/api/")) return;
    try {
      bodies.push(JSON.stringify(response.headers()) + (await response.text()));
    } catch {
      // Redirects and aborted requests have no body.
    }
  });
  return bodies;
}

export const JWT_PATTERN = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./;

/** Optional review screenshots (synthetic fixture data only). */
export async function capture(page: Page, name: string) {
  const directory = process.env.BYTECRAFT_STACK_SCREENSHOTS;
  if (!directory) return;
  await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true });
}

/** Same-origin API call with the session's CSRF token, as the web app sends it. */
export async function apiCall(
  page: Page,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  data?: object,
) {
  const origin = new URL(page.url()).origin;
  const me = await page.request.get("/api/v1/auth/me");
  const csrf = (await me.json()).session.csrfToken as string;
  return page.request.fetch(path, {
    method,
    headers: { origin, "x-csrf-token": csrf },
    ...(data && { data }),
  });
}

export const unique = () => Math.random().toString(36).slice(2, 8);
