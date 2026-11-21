import { expect, test } from "@playwright/test";

test("home page loads with disclaimer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Tender Intelligence" })).toBeVisible();
  await expect(page.getByText("Not affiliated with or endorsed by Wilo")).toBeVisible();
});
