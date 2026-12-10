import { expect, test } from "@playwright/test";

test("built web and API are reachable on one origin", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Bytecraft LoRaWAN" }),
  ).toBeVisible();

  const response = await page.request.get("/api");
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ service: "bytecraft-api" });
});
