// Source-level smoke: built web + API without a ChirpStack upstream.
// Real-upstream browser flows live in tests/e2e-stack and run in test-stack.sh.
import { expect, test } from "@playwright/test";

test("signed-out visitors land on the login page", async ({ page }) => {
  await page.goto("/tenants");
  await expect(page).toHaveURL(/\/login\?next=%2Ftenants$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email or username")).toBeFocused();
});

test("the API is same-origin and blocks unauthenticated and cross-site use", async ({
  page,
}) => {
  const service = await page.request.get("/api");
  expect(await service.json()).toEqual({ service: "bytecraft-api" });

  const me = await page.request.get("/api/v1/auth/me");
  expect(me.status()).toBe(401);
  expect(me.headers()["cache-control"]).toBe("no-store");
  expect((await me.json()).error.code).toBe("AUTH_REQUIRED");

  const forged = await page.request.post("/api/v1/auth/login", {
    headers: { origin: "https://evil.invalid" },
    data: { email: "a", password: "b" },
  });
  expect(forged.status()).toBe(403);
  expect((await forged.json()).error.code).toBe("CSRF_REJECTED");
});

test("application settings persist, fit short screens and follow system changes", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 320 });
  await page.goto("/login");
  const root = page.locator("html");
  await expect(root).toHaveCSS("color-scheme", "light");
  const opener = page.getByRole("button", { name: "Application settings" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Application settings" });
  const choice = (group: string, name: string) =>
    dialog.getByRole("group", { name: group }).getByRole("button", { name });
  await choice("Theme", "System").click();
  await choice("Accent color", "Indigo").click();
  await choice("Motion", "Reduced").click();
  await expect(choice("Motion", "Reduced")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(dialog.getByRole("button", { name: "Close" })).toBeInViewport();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(opener).toBeFocused();
  await page.reload();
  await expect(root).toHaveCSS("color-scheme", "dark");
  await expect(root).toHaveAttribute("data-accent", "indigo");
  await expect(root).toHaveAttribute("data-motion", "reduced");
  await expect(opener).toHaveCSS("transition-duration", "0s");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveCSS("color-scheme", "light");
});
