import { execFileSync, spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

// TEST DATA ONLY: scripts/eval-seed-test.ts creates 24 fake "E2E TEST" notices in the e2e database
// (dataset "e2e-test") and removes them again afterwards, so the other specs see the normal seed.
const env = { ...process.env, DATABASE_URL: "file:./prisma/e2e.db", APP_MODE: "recorded", EVAL_TEST_MODE: "1" };
const seed = (flag: string) => execFileSync("npx", ["tsx", "scripts/eval-seed-test.ts", flag], { env, stdio: "pipe" });
const run = (method = "all", split = "all") =>
  spawnSync("npx", ["tsx", "--conditions=react-server", "scripts/eval-run.ts", "--method", method, "--split", split], { env, encoding: "utf8" });

test.describe.configure({ mode: "serial" });
test.beforeAll(() => {
  seed("--setup");
  execFileSync("npm", ["run", "translate", "--", "--limit", "1"], {
    env: { ...env, AI_PROVIDER: "gemini", AI_MODEL: "gemini-3.1-flash-lite", AI_RECORDINGS_FILE: "tests/fixtures/translation-synthetic.json" },
    stdio: "pipe",
  });
});
test.afterAll(() => seed("--cleanup"));

test("detail opens in English and switches both fields to their source", async ({ page }) => {
  const db = new DatabaseSync("prisma/e2e.db", { readOnly: true });
  const row = db.prepare("SELECT id FROM Tender WHERE sourceId = 'E2E-DEV-1'").get()!;
  db.close();
  await page.goto(`/tenders/${row.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wastewater plant expansion");
  await expect(page.getByRole("heading", { name: "English (machine translation)", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "English (machine translation)" }).locator("mark")).toHaveCount(0);
  await page.getByRole("link", { name: "Show original text" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Membranbelebungsanlage");
  await expect(page.getByRole("heading", { name: "Original notice" })).toBeVisible();
});

test("evaluation shows the empty state before any run", async ({ page }) => {
  await page.goto("/evaluation");
  await expect(page.getByTestId("eval-empty")).toContainText("No results yet. Label the dataset first.");
  await expect(page.getByTestId("eval-progress")).toContainText("0 of 24 labelled");
  await expect(page.getByTestId("test-data-banner")).toBeVisible();
  await expect(page.getByTestId("headline-card")).toHaveCount(0);
  await expect(page.getByTestId("limitations")).toContainText("Not a random sample");
});

test("labelling is blind first: the hint appears only after choosing, then a label can be saved by key", async ({ page }) => {
  await page.goto("/evaluation/labels");
  await expect(page.getByText("Decide first; the word-based hint appears after you choose.").first()).toBeVisible();
  await expect(page.getByTestId("label-progress")).toHaveText("0 of 24 labelled");
  const card = page.getByTestId("label-card");
  // Before choosing: no suggestion, no evidence highlight, no button cue.
  await expect(card.getByTestId("hint-hidden")).toBeVisible();
  await expect(card.getByTestId("assistant-suggestion")).toHaveCount(0);
  await expect(card.getByText("Word-based hint:")).toHaveCount(0);
  await expect(card.locator("mark")).toHaveCount(0);
  await expect(card.getByText(/Suggested/)).toHaveCount(0);
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("Wastewater plant expansion");
  await expect(card.getByTestId("notice-text")).toContainText("membrane bioreactor");
  await card.getByRole("button", { name: "Show original text" }).click();
  await expect(card.getByTestId("notice-text")).toContainText("Membranbelebungsanlage");
  await card.getByRole("button", { name: "Show English" }).click();
  const firstTitle = await card.getByRole("heading", { level: 2 }).innerText();

  await page.getByLabel("Your name").fill("Test labeller");
  await card.getByRole("button", { name: /Not relevant/ }).click();
  await expect(page.getByTestId("label-progress")).toHaveText("1 of 24 labelled");
  // After choosing: the same notice stays, and the hint is shown for comparison.
  await expect(card.getByRole("heading", { level: 2 })).toHaveText(firstTitle);
  await expect(card.getByTestId("assistant-suggestion")).toBeVisible();
  await expect(card.getByTestId("assistant-suggestion")).toContainText("Word-based hint:");
  await expect(card.getByTestId("assistant-suggestion")).toContainText("Your first choice was Not relevant");
  await expect(card.getByTestId("hint-hidden")).toHaveCount(0);

  // Change the label after seeing the hint: still one labelled notice, first choice kept.
  await card.getByRole("button", { name: /Worth reviewing/ }).click();
  await expect(card.getByRole("status")).toContainText("Saved: Worth reviewing.");
  await expect(page.getByTestId("label-progress")).toHaveText("1 of 24 labelled");

  // Next notice: hidden again.
  await page.keyboard.press("n");
  await expect(card.getByRole("heading", { level: 2 })).not.toHaveText(firstTitle);
  await expect(card.getByTestId("hint-hidden")).toBeVisible();
  await expect(card.getByTestId("assistant-suggestion")).toHaveCount(0);
  await page.keyboard.press("2");
  await expect(page.getByTestId("label-progress")).toHaveText("2 of 24 labelled");
  await expect(card.getByTestId("assistant-suggestion")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("label-progress")).toHaveText("2 of 24 labelled");
  await expect(page.getByTestId("label-card").getByTestId("hint-hidden")).toBeVisible();
});

test("a run is refused with too few labels, then shows results on fake confirmed labels", async ({ page }) => {
  const refused = run();
  expect(refused.status).toBe(2);
  expect(refused.stderr).toContain("Refused");

  seed("--confirm-all");
  const ok = run();
  expect(ok.status, ok.stderr).toBe(0);

  await page.goto("/evaluation");
  await expect(page.getByTestId("test-data-banner")).toBeVisible();
  const cards = page.getByTestId("headline-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.filter({ hasText: "Keyword search" })).toContainText(/Found \d+ of 5 relevant tenders/);
  await expect(cards.filter({ hasText: "Keyword search" })).toContainText(/You would read \d+ of 11 notices/);
  await expect(cards.filter({ hasText: "Semantic search" })).toContainText("Not run:");
  await expect(cards.filter({ hasText: "AI assessment" })).toContainText("Not run:");
  await expect(page.getByRole("heading", { name: "Comparison" })).toBeVisible();
  await expect(page.getByTestId("error-table")).toContainText("E2E TEST");
  await expect(page.getByTestId("snapshot-info")).toContainText("eligible TEST labels");
});

test("a TEST-only snapshot without a comparable method has no error verdict", async ({ page }) => {
  const result = run("llm", "TEST");
  expect(result.status, result.stderr).toBe(0);
  await page.goto("/evaluation");
  await expect(page.getByTestId("snapshot-info")).toContainText("0 eligible DEV labels");
  await expect(page.getByText("No comparable results yet.")).toBeVisible();
  await expect(page.getByText("No errors on the labelled TEST notices.")).toHaveCount(0);
});
