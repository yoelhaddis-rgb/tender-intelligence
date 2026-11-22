import "dotenv/config";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

// The database is reset and seeded with synthetic tenders by `npm run pretest:e2e`.

test("dashboard shows funnel cards, filters and the tender table", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Tenders" })).toBeVisible();

  const funnel = page.getByRole("region", { name: "Funnel" });
  await expect(funnel.getByText("Imported", { exact: true })).toBeVisible();
  await expect(funnel.getByText("Worth reviewing")).toBeVisible();
  await expect(funnel.getByText("Decided by you")).toBeVisible();
  await expect(funnel.getByText("Closing within 7 days")).toBeVisible();

  const rows = page.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(10);
  await expect(page.getByText("Synthetic example", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Independent student prototype. Not affiliated with or endorsed by Wilo.")).toBeVisible();
  await expect(page.getByTestId("mode-badge")).toContainText("No live AI calls");

  // High priority comes first.
  await expect(rows.first()).toContainText("High");
});

test("filter by Martin narrows the rows", async ({ page }) => {
  await page.goto("/");
  const rows = page.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(10);
  const before = await rows.count();

  await page.getByRole("group", { name: "Brand" }).getByRole("link", { name: "Martin" }).click();
  await expect(page).toHaveURL(/brand=martin/);

  await expect.poll(async () => rows.count()).toBeLessThan(before);
  expect(await rows.count()).toBeGreaterThan(0);
  for (const text of await rows.allInnerTexts()) expect(text).toContain("Martin");
});

test("search works from the URL", async ({ page }) => {
  await page.goto("/?q=schwimm&review=all");
  await expect(page.getByText("No tenders match these filters")).toBeVisible();
  await page.goto("/?q=Seebach&review=all");
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(1);
});

test("open a tender, see evidence, save decisions and keep them after reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Erweiterung Kläranlage Musterstadt/ }).click();

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Membranbelebungsanlage");
  await expect(page.getByRole("heading", { name: "Original notice" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI assessment" })).toBeVisible();
  await expect(page.getByText("Simulated analysis (fixture)")).toBeVisible();
  await expect(page.getByText("Quote found in source").first()).toBeVisible();
  await expect(page.locator("mark").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your decision" })).toBeVisible();
  await expect(page.getByText("Stored separately from the AI assessment")).toBeVisible();
  await expect(page.getByText("No decision yet")).toBeVisible();

  await page.getByLabel("Needs investigation").check({ force: true });
  await page.getByLabel("Note (optional)").fill("Call the project lead about the membrane specification.");
  await page.getByRole("button", { name: "Save decision" }).click();
  await expect(page.getByText("Your decision is saved.")).toBeVisible();

  await page.reload();
  const history = page.getByTestId("decision-history");
  await expect(history).toContainText("Needs investigation");
  await expect(history).toContainText("Call the project lead about the membrane specification.");
  await expect(page.getByLabel("Needs investigation")).toBeChecked();

  // A second decision goes on top; the first one stays in the history.
  await page.getByLabel("Potentially relevant").check({ force: true });
  await page.getByRole("button", { name: "Save decision" }).click();
  await expect(page.getByText("Your decision is saved.")).toBeVisible();
  await page.reload();
  await expect(history.locator("li")).toHaveCount(2);
  await expect(history.locator("li").first()).toContainText("Potentially relevant");

  // The dashboard shows it.
  await page.goto("/?review=decided");
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("table")).toContainText("Potentially relevant");
});

test("a missing recording shows an error and keeps the notice available", async ({ page }) => {
  await page.goto("/?q=zwembad&review=all");
  await page.getByRole("link", { name: /zwembad De Waterlelie/ }).click();
  const button = page.getByRole("button", { name: "Analyze tender" });
  if (process.env.APP_MODE !== "recorded") throw new Error("This test requires recorded mode.");
  await button.click();
  await expect(page.getByRole("region", { name: "AI assessment" }).getByRole("status")).toContainText("There is no saved recording for this tender.");
  await expect(button).toBeEnabled();
  await expect(page.getByText("No assessment yet")).toBeVisible();
  await expect(page.getByText("Synthetic example", { exact: true }).first()).toBeVisible();
});

test("unknown tender shows a not-found page", async ({ page }) => {
  await page.goto("/tenders/does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("navigation reaches the evaluation page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Evaluation" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Evaluation" })).toBeVisible();
  await expect(page.getByTestId("limitations")).toBeVisible();
});

test("menu separates daily work from pages for managers and builders", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  const daily = nav.getByRole("group", { name: "Daily work" });
  const managers = nav.getByRole("group", { name: "For managers and builders" });
  await expect(daily.getByText("Daily work", { exact: true })).toBeVisible();
  await expect(managers.getByText("For managers and builders", { exact: true })).toBeVisible();
  await expect(daily.getByRole("link")).toHaveText(["Tenders"]);
  await expect(managers.getByRole("link")).toHaveText(["Evaluation", "Business case", "Sources", "Settings", "Usage & costs"]);

  // On a phone the headings are only for screen readers, but both groups stay usable.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(managers).toBeAttached();
  // sr-only leaves a 1×1 px box, which Playwright still counts as "visible", so check the size.
  const headingBox = await managers.getByText("For managers and builders", { exact: true }).boundingBox();
  expect(headingBox?.width ?? 0).toBeLessThanOrEqual(1);
  await managers.getByRole("link", { name: "Business case" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Business case" })).toBeVisible();
});

test("take screenshots of the dashboard and a detail page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?review=all");
  await expect(page.getByRole("table")).toBeVisible();
  await page.screenshot({ path: "test-results/screens/dashboard.png", fullPage: true });

  await page.getByRole("link", { name: /Wasserwerk Nordheide/ }).click();
  await expect(page.getByRole("heading", { name: "AI assessment" })).toBeVisible();
  await page.screenshot({ path: "test-results/screens/detail.png", fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?review=all");
  await expect(page.getByRole("table")).toBeVisible();
  await page.screenshot({ path: "test-results/screens/dashboard-mobile.png", fullPage: true });
});

test("no sideways page scroll on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of ["/?review=all", "/?review=all&q=Nordheide"]) {
    await page.goto(url);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
  await page.getByRole("link", { name: /Wasserwerk Nordheide/ }).click();
  await expect(page.getByRole("heading", { name: "AI assessment" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a rejected quote stays unverified even when the description contains it", async ({ page }) => {
  const file = (process.env.DATABASE_URL ?? "file:./prisma/dev.db").replace(/^file:/, "");
  const db = new DatabaseSync(file);
  const row = db.prepare(`
    SELECT a.id, a.tenderId, a.output FROM Analysis a JOIN Tender t ON t.id = a.tenderId
    WHERE t.source = 'SYNTHETIC' AND t.title LIKE 'Erweiterung Kläranlage Musterstadt%' AND a.isRecorded = 1
  `).get() as { id: string; tenderId: string; output: string };
  const warning = "High priority but no verified quote. Check the notice yourself.";
  const save = db.prepare("UPDATE Analysis SET output = ? WHERE id = ?");
  try {
    const fixture = JSON.parse(row.output);
    fixture.matches = [{ ...fixture.matches[0], evidenceQuote: "MBR", evidenceVerified: false }];
    fixture.evidenceWarning = warning;
    save.run(JSON.stringify(fixture), row.id);
    await page.goto(`/tenders/${row.tenderId}`);
    await expect(page.getByText(warning)).toBeVisible();
    await expect(page.getByText(/Quote not found in source/)).toBeVisible();
    await expect(page.locator("mark")).toHaveCount(0);
    await expect(page.getByText("Quote found in source", { exact: true })).toHaveCount(0);
  } finally {
    save.run(row.output, row.id);
    db.close();
  }
});

test("legacy analysis evidence is marked out of date", async ({ page }) => {
  const file = (process.env.DATABASE_URL ?? "file:./prisma/dev.db").replace(/^file:/, "");
  const db = new DatabaseSync(file);
  const row = db.prepare(`
    SELECT a.id, a.tenderId, a.provider, a.promptVersion FROM Analysis a JOIN Tender t ON t.id = a.tenderId
    WHERE t.source = 'SYNTHETIC' AND t.title LIKE 'Erweiterung Kläranlage Musterstadt%' AND a.isRecorded = 1
  `).get() as { id: string; tenderId: string; provider: string; promptVersion: string };
  const save = db.prepare("UPDATE Analysis SET provider = ?, promptVersion = ? WHERE id = ?");
  try {
    save.run("gemini", "tender-analysis-v1", row.id);
    await page.goto(`/tenders/${row.tenderId}`);
    await expect(page.getByText(/This analysis is out of date/)).toBeVisible();
    await expect(page.locator("mark")).toHaveCount(0);
    await expect(page.getByText("Quote found in source", { exact: true })).toHaveCount(0);
  } finally {
    save.run(row.provider, row.promptVersion, row.id);
    db.close();
  }
});

test("a recorded assessment appears with its evidence and is reused", async ({ page }) => {
  expect(process.env.APP_MODE).toBe("recorded");
  expect(process.env.DATABASE_URL).toBe("file:./prisma/e2e.db");
  const db = new DatabaseSync("./prisma/e2e.db");
  try {
    execFileSync("npm", ["run", "seed:synthetic"], { stdio: "pipe" });
    const row = db.prepare("SELECT id FROM Tender WHERE sourceId = 'SYN-FBB99-001-MBR'").get()!;
    await page.goto(`/tenders/${row.id}`);
    const panel = page.getByRole("region", { name: "AI assessment" });
    const analyze = panel.getByRole("button", { name: "Analyze tender" });
    // Hold the action request until the browser shows the pending state.
    const gate = Promise.withResolvers<void>();
    await page.route("**/tenders/*", async route => {
      if (route.request().method() === "POST") await gate.promise;
      await route.continue();
    });
    try {
      await analyze.click();
      await expect(panel.getByRole("button", { name: "Analyzing…" })).toBeDisabled();
    } finally {
      gate.resolve();
    }
    await expect(panel.getByRole("status")).toHaveText("Your assessment is ready.");
    await expect(panel.getByText("Recorded result")).toBeVisible();
    await expect(page.locator("mark").first()).toBeVisible();
    await analyze.click();
    await expect(panel.getByRole("status")).toContainText("already checked");
    await page.reload();
    await expect(panel.getByText("Recorded result")).toBeVisible();
  } finally {
    db.prepare("DELETE FROM Tender WHERE source = 'SYNTHETIC' AND sourceId LIKE 'SYN-FBB99-%'").run();
    db.close();
  }
});
