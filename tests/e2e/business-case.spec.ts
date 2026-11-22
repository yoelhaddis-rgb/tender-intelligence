import { test, expect } from "@playwright/test";

test("edit and compare workloads, then inspect the sources and server settings", async ({ page }) => {
  await page.goto("/business-case");
  const volume = page.getByLabel("Notices per week", { exact: true });
  await expect(volume).toHaveValue("200");
  await page.getByLabel("Scenario defaults").selectOption({ label: "Conservative" });
  await expect(page.getByText("Reviewing flagged notices takes more time", { exact: false })).toBeVisible();
  await expect(page.getByText("-3.25", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Seconds to glance at a non-flagged notice")).toHaveValue("30");
  await page.getByLabel("Scenario defaults").selectOption({ label: "Base" });
  await expect(page.getByText("13.33", { exact: true })).toBeVisible();
  await page.getByLabel("Scenario defaults").selectOption({ label: "Optimistic" });
  await expect(volume).toHaveValue("250");
  await volume.fill("0");
  await expect(page.getByText("Estimate · your input")).toBeVisible();
  await volume.fill("");
  await expect(page.getByText(/Enter a valid non-negative/)).toBeVisible();
  await page.getByRole("link", { name: "Sources & methodology" }).click();
  await expect(page.getByRole("link", { name: "KTH tender screening study" })).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByText("AI_MAX_PER_RUN")).toBeVisible();
  await page.getByRole("link", { name: "View usage & costs" }).click();
  await expect(page.getByRole("heading", { name: "Live analysis calls" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Evaluation runs" })).toBeVisible();
});
