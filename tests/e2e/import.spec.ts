import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

// These tests never call the live TED API: `npm run test:e2e` starts the app with TED_FIXTURE_MODE=1,
// which serves the saved real responses from tests/fixtures/ted (9 notices).
// They also use their own database (prisma/e2e.db), because they save and delete TED tenders.
const url = process.env.DATABASE_URL ?? "";
const safe = process.env.TED_FIXTURE_MODE === "1" && url.includes("e2e");
test.skip(!safe, "Run with `npm run test:e2e` (needs TED_FIXTURE_MODE=1 and the e2e database).");
test.describe.configure({ mode: "serial" });

/** Runs a few lines of Prisma code against the e2e database (the Prisma client is ESM, so it runs through tsx). */
function dbEval(body: string): unknown {
  const script = `
    import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
    import { PrismaClient } from "./src/generated/prisma/client";
    const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }) });
    try {
      const out = await (async () => { ${body} })();
      console.log("RESULT:" + JSON.stringify(out ?? null));
    } finally {
      await db.$disconnect();
    }
  `;
  const output = execFileSync("npx", ["tsx", "--input-type=module", "-e", script], { encoding: "utf8", env: process.env });
  return JSON.parse(output.split("RESULT:").pop() ?? "null");
}

const countTed = () => dbEval('return db.tender.count({ where: { source: "TED", dataCategory: "REAL_PUBLIC" } });');

function cleanUp() {
  dbEval('await db.tender.deleteMany({ where: { source: "TED" } }); await db.importBatch.deleteMany({});');
}

test.beforeAll(() => {
  if (safe) cleanUp();
});

test.afterAll(() => {
  if (safe) cleanUp();
});

test("the dashboard links to the import page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Import public tenders" }).click();
  await expect(page).toHaveURL(/\/import$/);
  await expect(page.getByRole("heading", { level: 1, name: "Import public tenders" })).toBeVisible();
});

test("the form starts with the default scope", async ({ page }) => {
  await page.goto("/import");
  await expect(page.getByText("Only public notices are used.")).toBeVisible();
  for (const name of ["Germany", "Netherlands", "Austria", "Belgium", "Switzerland", "Luxembourg"]) {
    await expect(page.getByRole("checkbox", { name })).toBeChecked();
  }
  for (const name of [/Sewer works/, /Wastewater treatment plant works/, /Pumps/, /Sewage & refuse services/, /Hydraulic \/ flood protection works/]) {
    await expect(page.getByRole("checkbox", { name })).toBeChecked();
  }
  await expect(page.getByLabel("Published in the last")).toHaveValue("180");
  await expect(page.getByLabel(/Maximum notices/)).toHaveValue("60");
  await expect(page.getByText("No imports yet")).toBeVisible();
});

test("a form without countries gives a clear message", async ({ page }) => {
  await page.goto("/import");
  for (const name of ["Germany", "Netherlands", "Austria", "Belgium", "Switzerland", "Luxembourg"]) {
    await page.getByRole("checkbox", { name }).uncheck();
  }
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This did not work" })).toContainText("Pick at least one country.");
});

test("preview, import and a second import (duplicates)", async ({ page }) => {
  await page.goto("/import");

  // Preview saves nothing.
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("heading", { name: /Preview: 9 notices/ })).toBeVisible();
  const rows = page.getByRole("table", { name: /Notices found on TED/ }).locator("tbody tr");
  await expect(rows).toHaveCount(9);
  await expect(rows.first()).toContainText("New");
  await expect(page.getByText("9 new, 0 already imported. Nothing is saved yet.")).toBeVisible();
  expect(countTed()).toBe(0);
  await page.screenshot({ path: "test-results/screens/import-preview.png", fullPage: true });

  // Import.
  await page.getByRole("button", { name: "Import these notices" }).click();
  const result = page.getByRole("list", { name: "Import result" });
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
  await expect(result.getByRole("listitem").filter({ hasText: "New tenders" })).toHaveText(/9\s*New tenders/);
  await expect(result.getByRole("listitem").filter({ hasText: "Already imported" })).toHaveText(/0\s*Already imported/);
  expect(countTed()).toBe(9);
  await expect(page.getByRole("table", { name: "The last 5 imports" }).locator("tbody tr")).toHaveCount(1);

  // Preview again: everything is marked as already imported. Then import again: only duplicates.
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByText("0 new, 9 already imported. Nothing is saved yet.")).toBeVisible();
  await expect(rows.first()).toContainText("Already imported");
  await page.getByRole("button", { name: "Import these notices" }).click();
  await expect(result.getByRole("listitem").filter({ hasText: "New tenders" })).toHaveText(/0\s*New tenders/);
  await expect(result.getByRole("listitem").filter({ hasText: "Already imported" })).toHaveText(/9\s*Already imported/);
  expect(countTed()).toBe(9);
  await expect(page.getByRole("table", { name: "The last 5 imports" }).locator("tbody tr")).toHaveCount(2);

  // The real tenders show up on the dashboard, next to the labelled synthetic ones.
  await page.goto("/");
  await expect(page.getByText("Synthetic example", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Construction de la Station d'épuration de Strée" })).toBeVisible();
});
