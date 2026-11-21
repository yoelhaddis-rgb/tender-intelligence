import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { analyzeBatch, analyzeTender } from "@/lib/ai/analyze";
import { getAiConfig } from "@/lib/ai/config";
import { ProviderError } from "@/lib/ai/providers";
import { getSpentEur } from "@/lib/ai/cost";
import type { AnalysisInput, AnalysisProvider, AnalysisResult } from "@/lib/ai/providers";
import type { AnalysisOutput } from "@/lib/ai/schema";

/** Fake provider: returns queued answers and counts calls. No network. */
class FakeProvider implements AnalysisProvider {
  readonly id = "fake";
  readonly isRecorded = false;
  calls: AnalysisInput[] = [];
  constructor(
    readonly model: string,
    private answers: string[],
  ) {}
  async analyze(input: AnalysisInput): Promise<AnalysisResult> {
    this.calls.push(input);
    const rawText = this.answers.shift() ?? "{}";
    return { rawText, inputTokens: 1000, outputTokens: 200, durationMs: 5 };
  }
}

const GOOD: AnalysisOutput = {
  summary: "Throttle for a stormwater tank.",
  priority: "HIGH",
  opportunityType: "INDIRECT",
  suggestedBrand: "Wilo Steinhardt",
  matches: [
    {
      capabilityId: "steinhardt-flow-regulation",
      capability: "Flow regulators",
      brand: "Wilo Steinhardt",
      reason: "A vortex throttle is requested.",
      evidenceQuote: "Einbau einer Wirbeldrossel",
    },
  ],
  missingInformation: [],
  riskFactors: [],
  reasonsMightBeIrrelevant: [],
  explanation: "Works contract with a throttle as a component.",
  recommendedAction: "Contact the likely contractor.",
};

let dir: string;
let db: PrismaClient;
let tenderId: string;
const MODEL = "gemini-3.1-flash-lite";

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "wti-analyze-"));
  const file = join(dir, "test.db");
  const raw = new DatabaseSync(file);
  const migrations = join(process.cwd(), "prisma/migrations");
  for (const m of readdirSync(migrations).filter((d) => !d.endsWith(".toml")).sort()) {
    raw.exec(readFileSync(join(migrations, m, "migration.sql"), "utf8"));
  }
  raw.close();
  db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${file}` }) });
  const t = await db.tender.create({
    data: {
      source: "SYNTHETIC",
      sourceId: "TEST-1",
      dataCategory: "SYNTHETIC",
      title: "Neubau RÜB",
      analysisText: "Lieferung und Einbau einer Wirbeldrossel im Drosselschacht.",
      contentHash: "hash-1",
    },
  });
  tenderId = t.id;
});

afterAll(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  await db.aiCall.deleteMany();
  await db.analysis.deleteMany();
  await db.evalRun.deleteMany();
});

const liveConfig = (over: Record<string, string> = {}) => getAiConfig({ APP_MODE: "live", AI_MIN_DELAY_MS: "0", ...over });

describe("analyzeTender", () => {
  it("stores a validated result with verified evidence and metadata", async () => {
    const provider = new FakeProvider(MODEL, [JSON.stringify(GOOD)]);
    const r = await analyzeTender(tenderId, { db, provider, config: liveConfig() });
    expect(r.status).toBe("OK");
    expect(r.verifiedQuotes).toBe(1);
    const row = await db.analysis.findUniqueOrThrow({ where: { id: r.analysisId } });
    expect(row).toMatchObject({ method: "LLM", model: MODEL, priority: "HIGH", opportunityType: "INDIRECT", costEur: 0 });
    expect(row.promptVersion).toBeTruthy();
    expect(row.catalogVersion).toBeTruthy();
    const out = JSON.parse(row.output);
    expect(out.matches[0].evidenceVerified).toBe(true);
    expect(out.meta.paidEquivalentEur).toBeGreaterThan(0);
    expect(out.meta.actualCostEur).toBe(0);
  });

  it("is idempotent: a second run makes no call unless forced", async () => {
    const provider = new FakeProvider(MODEL, [JSON.stringify(GOOD), JSON.stringify(GOOD)]);
    await analyzeTender(tenderId, { db, provider, config: liveConfig() });
    const again = await analyzeTender(tenderId, { db, provider, config: liveConfig() });
    expect(again.status).toBe("SKIPPED_EXISTING");
    expect(provider.calls).toHaveLength(1);
    const forced = await analyzeTender(tenderId, { db, provider, config: liveConfig(), force: true });
    expect(forced.status).toBe("OK");
    expect(provider.calls).toHaveLength(2);
    expect(await db.analysis.count()).toBe(1);
  });

  it("retries once with the validation error, then stores INVALID_OUTPUT", async () => {
    const provider = new FakeProvider(MODEL, ["not json", JSON.stringify({ ...GOOD, priority: "MAYBE" })]);
    const r = await analyzeTender(tenderId, { db, provider, config: liveConfig() });
    expect(r.status).toBe("INVALID_OUTPUT");
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[1].messages.at(-1)?.text).toMatch(/not valid/);
    expect(r.inputTokens).toBe(2000);
  });

  it("accepts a corrected answer on the retry", async () => {
    const provider = new FakeProvider(MODEL, ["{}", JSON.stringify(GOOD)]);
    const r = await analyzeTender(tenderId, { db, provider, config: liveConfig() });
    expect(r.status).toBe("OK");
  });

  it("flags HIGH without verified quotes but keeps the AI priority", async () => {
    const paraphrased = { ...GOOD, matches: [{ ...GOOD.matches[0], evidenceQuote: "installation of a vortex throttle" }] };
    const provider = new FakeProvider(MODEL, [JSON.stringify(paraphrased)]);
    const r = await analyzeTender(tenderId, { db, provider, config: liveConfig() });
    expect(r.priority).toBe("HIGH");
    expect(r.evidenceWarning).toBeDefined();
  });

  it("refuses with SKIPPED_BUDGET when the next call would exceed the cap", async () => {
    await db.evalRun.create({ data: { method: "LLM", config: "{}", datasetVersion: "t", split: "DEV", costEur: 0.999 } });
    const provider = new FakeProvider(MODEL, [JSON.stringify(GOOD)]);
    const r = await analyzeTender(tenderId, { db, provider, config: liveConfig({ AI_BUDGET_CAP_EUR: "1" }) });
    expect(r.status).toBe("SKIPPED_BUDGET");
    expect(provider.calls).toHaveLength(0);
  });

  it("records the real cost on the paid tier", async () => {
    const provider = new FakeProvider(MODEL, [JSON.stringify(GOOD)]);
    const r = await analyzeTender(tenderId, { db, provider, config: liveConfig({ AI_BILLING_TIER: "paid" }) });
    // 1000 in * 0.25/1M + 200 out * 1.5/1M = 0.00055 USD, factor 1.0
    expect(r.costEur).toBeCloseTo(0.00055, 8);
  });

  it("holds funds across concurrent calls until measured usage is saved", async () => {
    const provider = new FakeProvider(MODEL, [JSON.stringify(GOOD)]);
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const analyze = provider.analyze.bind(provider);
    vi.spyOn(provider, "analyze").mockImplementation(async input => {
      started.resolve();
      await release.promise;
      return analyze(input);
    });
    const first = analyzeTender(tenderId, { db, provider, config: liveConfig() });
    await started.promise;
    try {
      const hold = await db.aiCall.findFirstOrThrow();
      const other = await db.tender.create({ data: { source: "SYNTHETIC", sourceId: "concurrent",
        dataCategory: "SYNTHETIC", title: "Other notice", contentHash: "other" } });
      const second = await analyzeTender(other.id, { db, provider,
        config: liveConfig({ AI_BUDGET_CAP_EUR: String(hold.reservedEur * 1.5) }) });
      expect(second.status).toBe("SKIPPED_BUDGET");
      expect(provider.analyze).toHaveBeenCalledTimes(1);
    } finally {
      release.resolve();
      await first;
    }
  });

  it("retains both paid calls when a forced analysis replaces its result", async () => {
    const provider = new FakeProvider(MODEL, [JSON.stringify(GOOD), JSON.stringify(GOOD)]);
    const opts = { db, provider, config: liveConfig({ AI_BILLING_TIER: "paid" }) };
    await analyzeTender(tenderId, opts);
    await analyzeTender(tenderId, { ...opts, force: true });
    expect(await db.analysis.count()).toBe(1);
    expect(await db.aiCall.count()).toBe(2);
    expect(await getSpentEur(db)).toBeCloseTo(0.0011, 8);
    const replay: AnalysisProvider = { model: MODEL, id: "recorded", isRecorded: true,
      analyze: async () => ({ rawText: JSON.stringify(GOOD), inputTokens: 1000, outputTokens: 200, durationMs: 0 }) };
    await analyzeTender(tenderId, { db, provider: replay, config: getAiConfig({}), force: true });
    expect(await db.aiCall.count()).toBe(2);
    expect(await getSpentEur(db)).toBeCloseTo(0.0011, 8);
  });

  it("limits transport and repair together to three separately reserved requests", async () => {
    const provider = new FakeProvider(MODEL, ["{}"]);
    vi.spyOn(provider, "analyze")
      .mockRejectedValueOnce(new ProviderError("busy", 429))
      .mockResolvedValueOnce({ rawText: "{}", inputTokens: 10, outputTokens: 1, durationMs: 1 })
      .mockRejectedValueOnce(new ProviderError("busy", 429));
    const result = await analyzeTender(tenderId, { db, provider, config: liveConfig() });
    expect(result.status).toBe("ERROR");
    expect(provider.analyze).toHaveBeenCalledTimes(3);
    expect(await db.aiCall.count()).toBe(3);
    expect(await db.aiCall.count({ where: { status: "SETTLED" } })).toBe(1);
  });

  it("retains the upper bound for an unknown paid outcome", async () => {
    const provider = new FakeProvider(MODEL, []);
    vi.spyOn(provider, "analyze").mockRejectedValue(new ProviderError("upstream outcome unknown", 502));
    const opts = { db, provider, config: liveConfig({ AI_BILLING_TIER: "paid" }) };
    expect((await analyzeTender(tenderId, opts)).status).toBe("ERROR");
    const hold = await db.aiCall.findFirstOrThrow({ where: { status: "FAILED_UNKNOWN_CHARGE" } });
    const next = await analyzeTender(tenderId, { ...opts, config: { ...opts.config, budgetCapEur: hold.reservedEur } });
    expect(next.status).toBe("SKIPPED_BUDGET");
    expect(provider.analyze).toHaveBeenCalledTimes(1);
  });

  it("refuses an injected live provider in recorded mode", async () => {
    const provider = new FakeProvider(MODEL, []);
    await expect(analyzeTender(tenderId, { db, provider, config: getAiConfig({}) })).rejects.toThrow(/replay provider/);
    expect(provider.calls).toHaveLength(0);
  });

  it("refuses a live call for a model without a verified price", async () => {
    const provider = new FakeProvider("unknown-model", [JSON.stringify(GOOD)]);
    const r = await analyzeTender(tenderId, { db, provider, config: liveConfig() });
    expect(r.status).toBe("ERROR");
    expect(provider.calls).toHaveLength(0);
  });

  it("analyzeBatch respects AI_MAX_PER_RUN", async () => {
    const provider = new FakeProvider(MODEL, [JSON.stringify(GOOD)]);
    const out = await analyzeBatch([tenderId, tenderId, tenderId], 3, { db, provider, config: liveConfig({ AI_MAX_PER_RUN: "1" }) });
    expect(out).toHaveLength(1);
  });
});
