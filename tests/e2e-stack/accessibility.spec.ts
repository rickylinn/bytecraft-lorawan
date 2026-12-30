// M10 accessibility regression (ADR 072): automated WCAG 2.2 A/AA rules on the
// main pages, in light and dark themes and on a phone-sized viewport, plus the
// keyboard path through sign-in. Pages are only viewed; nothing is changed.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { fixture, operator, signIn } from "./fixture.ts";

const WCAG = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22a",
  "wcag22aa",
];
const { tenantA, scopedApplication, foreignDevice, profile } = fixture;
const app = `/tenants/${tenantA.id}/applications/${scopedApplication.id}`;

const PAGES = [
  "/dashboard",
  "/tenants",
  `/tenants/${tenantA.id}/dashboard`,
  `/tenants/${tenantA.id}`,
  `/tenants/${tenantA.id}/gateways`,
  `/tenants/${tenantA.id}/gateways/new`,
  `/tenants/${tenantA.id}/relay-gateways`,
  `/tenants/${tenantA.id}/applications`,
  app,
  `${app}/devices`,
  `${app}/devices/new`,
  `${app}/integrations`,
  `${app}/integrations/http/new`,
  `${app}/multicast-groups`,
  `${app}/multicast-groups/new`,
  `${app}/relays`,
  `${app}/fuota`,
  `${app}/fuota/new`,
  `/tenants/${tenantA.id}/device-profiles`,
  `/tenants/${tenantA.id}/device-profiles/${profile.id}`,
  `/tenants/${tenantA.id}/device-profiles/new`,
  `/tenants/${tenantA.id}/users`,
  `/tenants/${tenantA.id}/api-keys`,
  "/device-profiles/global",
  "/device-profiles/catalog",
  "/regions",
  "/admin/users",
  "/admin/api-keys",
  "/account",
];

async function audit(page: Page, label: string) {
  await expect(page.locator("#content")).toBeVisible();
  // Let queries settle so loaded content, not a skeleton, is checked.
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const found = result.violations.map(
    (v) =>
      `${label}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
  expect(found, `WCAG violations on ${label}`).toEqual([]);
}

test("the sign-in page passes WCAG checks and works from the keyboard", async ({
  page,
}) => {
  await page.goto("/login");
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);

  // The sign-in form focuses its first field on load.
  await expect(page.getByLabel("Email or username")).toBeFocused();
  await page.keyboard.type(operator.email);
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  await page.keyboard.type(operator.password);
  await page.keyboard.press("Enter");
  await expect(page).not.toHaveURL(/\/login/);
  // The URL changes before the lazily loaded page renders; a Tab sent earlier
  // lands on the departing sign-in form. Wait until the shell has settled.
  await expect(page.locator("#content")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);

  // The first Tab on an application page reveals the skip link, which moves
  // focus past the navigation.
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#content$/);
});

for (const scheme of ["light", "dark"] as const) {
  test(`main pages pass WCAG 2.2 AA checks in the ${scheme} theme`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page, operator);
    await page.getByRole("button", { name: "Application settings" }).click();
    await page
      .getByRole("group", { name: "Theme" })
      .getByRole("button", { name: "System" })
      .click();
    await expect(page.locator("html")).toHaveCSS("color-scheme", scheme);
    await audit(page, `${scheme} settings`);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    for (const path of PAGES) {
      await page.goto(path);
      await audit(page, `${scheme} ${path}`);
    }
  });
}

test("device tabs, dialogs and the phone layout pass WCAG checks", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signIn(page, operator);
  const device = `/tenants/${fixture.tenantB.id}/applications/${foreignDevice.applicationId}/devices/${foreignDevice.devEui}`;
  await page.goto(device);
  for (const tab of ["Details", "Activation", "Downlink queue", "Metrics"]) {
    await page.getByRole("tab", { name: tab }).click();
    await audit(page, `device ${tab}`);
  }

  // An open menu and an open dialog are checked as rendered, then dismissed.
  await page.goto(`/tenants/${tenantA.id}/api-keys`);
  // Opened from the keyboard; on Escape focus must return to the opener.
  const opener = page.getByRole("button", { name: "Create API key" });
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await audit(page, "API key dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(opener).toBeFocused();

  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of [
    "/dashboard",
    `${app}/devices`,
    `/tenants/${tenantA.id}/gateways`,
  ]) {
    await page.goto(path);
    await audit(page, `phone ${path}`);
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await audit(page, "phone navigation");
});
