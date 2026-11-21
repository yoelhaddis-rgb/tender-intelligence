import { readFileSync, writeFileSync } from "node:fs";
import { recordsFile, type RecordArchive } from "@/lib/evaluation/definition";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { getAiConfig } from "@/lib/ai/config";
import { PROMPT_VERSION } from "@/lib/ai/prompt";
import type { Capability } from "@/lib/catalog/schema";
import type { EmbeddingProvider } from "@/lib/evaluation/embeddings";
import { embeddingText } from "@/lib/evaluation/embeddings";
import { buildErrorRows, inVariantOrder, type RunView } from "@/lib/evaluation/report";
import {
  currentDatasetVersion, EvalRefusedError, runEvaluation, type IncompleteMetrics, type RunMetrics, type SnapshotLabel,
} from "@/lib/evaluation/runner";
import { createEvalTestDb, fakeNotice, hash, seedDataset } from "../support/eval-db";

// TEST DATA ONLY: every notice and label here is made up and lives in a temp database.
const config = getAiConfig({ APP_MODE: "recorded" });

/** Deterministic fake embeddings: no network. */
const fakeProvider: EmbeddingProvider = {
  model: "fake",
  async embed(texts) {
    return {
      vectors: texts.map((t) => [/abwasser|regen|pump|drossel/i.test(t) ? 1 : 0.1, /büro/i.test(t) ? 1 : 0.1, 0.3]),
      inputTokens: null,
      durationMs: 5,
    };
  },
};

let t: ReturnType<typeof createEvalTestDb>;
let db: PrismaClient;
let ids: Record<string, string>;
let cacheFile: string;

async function addAnalysis(sourceId: string, opts: { sourceHash?: string; priority?: string } = {}) {
  const n = [...Array(12).keys()].flatMap((i) => [fakeNotice("DEV", i), fakeNotice("TEST", i)]).find((x) => x.sourceId === sourceId)!;
  await db.analysis.create({
    data: {
      tenderId: ids[sourceId], method: "LLM", model: config.model, promptVersion: PROMPT_VERSION,
      sourceHash: opts.sourceHash ?? hash(n.text), status: "OK", priority: opts.priority ?? (n.relevant ? "MEDIUM" : "LOW"),
      output: JSON.stringify({ explanation: `Fake explanation for ${sourceId}` }), inputTokens: 100, outputTokens: 10, costEur: 0, durationMs: 50,
    },
  });
}

const run = (extra: Partial<Parameters<typeof runEvaluation>[0]> = {}) =>
  runEvaluation({
    db, config, families: ["KEYWORD", "SEMANTIC", "LLM"], datasetDir: t.dir, embeddingProvider: fakeProvider, embeddingCacheFile: cacheFile,
    env: {}, ...extra,
  });

beforeAll(() => {
  t = createEvalTestDb("eval-runner-test");
  db = t.db;
  cacheFile = path.join(t.dir, "embeddings.json");
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await db.evalSnapshot.deleteMany({});
  await db.evalRun.deleteMany({});
  await db.analysis.deleteMany({});
  await db.evalLabel.deleteMany({});
  await db.aiCall.deleteMany({});
  await db.tender.deleteMany({});
  ({ ids } = await seedDataset(db, t.dir));
});

describe("finding 1: every method needs a current prediction for every scorable notice", () => {
  it("marks the LLM run INCOMPLETE when predictions are missing or stale, and shows no metrics", async () => {
    for (let i = 0; i < 12; i++) {
      const n = fakeNotice("TEST", i);
      if (i === 0) continue; // missing
      await addAnalysis(n.sourceId, i === 1 ? { sourceHash: hash("an older text") } : {}); // i = 1: stale
    }
    const { runs } = await run({ splits: ["TEST"] });
    const llm = runs.filter((r) => r.config.family === "LLM");
    expect(llm).toHaveLength(2);
    for (const r of llm) {
      expect(r.metrics.incomplete).toBe(true);
      const m = r.metrics as IncompleteMetrics;
      expect(m.missing).toBe(2);
      expect(m.scorable).toBe(12);
      expect(m.reason).toMatch(/Incomplete: 2 of 12 predictions missing/);
      expect("precision" in m).toBe(false);
    }
    const keyword = runs.find((r) => r.config.family === "KEYWORD")!;
    expect(keyword.metrics.incomplete).toBeFalsy();
    expect((keyword.metrics as RunMetrics).n).toBe(12);
  });

  it("publishes LLM metrics on exactly the same notices as keyword when every prediction exists", async () => {
    for (let i = 0; i < 12; i++) await addAnalysis(fakeNotice("TEST", i).sourceId);
    const { runs } = await run({ splits: ["TEST"] });
    const n = (family: string) => (runs.find((r) => r.config.family === family && r.config.primary)!.metrics as RunMetrics).n;
    expect(n("LLM")).toBe(12);
    expect(n("LLM")).toBe(n("KEYWORD"));
    expect(n("SEMANTIC")).toBe(12);
  });
});

describe("finding 2: one snapshot per eval:run", () => {
  it("gives all method runs of both splits the same snapshot id and freezes the labels", async () => {
    const tenderId = ids[fakeNotice("DEV", 0).sourceId];
    const firstEnglish = JSON.stringify({ title: { text: "Synthetic English title", source: "machine" }, description: null });
    await db.evalLabel.updateMany({ where: { tenderId }, data: { firstEnglish, firstReadOriginal: false } });
    const { snapshotId, runs } = await run();
    expect(runs.length).toBe(10); // 5 variants x 2 splits
    expect(new Set(runs.map((r) => r.config.snapshotId))).toEqual(new Set([snapshotId]));
    const snap = await db.evalSnapshot.findUniqueOrThrow({ where: { id: snapshotId }, include: { runs: true } });
    expect(snap.status).toBe("COMPLETE");
    expect(snap.runs).toHaveLength(10);
    const labels = JSON.parse(snap.labels) as SnapshotLabel[];
    expect(labels).toHaveLength(24);
    expect(labels.find(l => l.tenderId === tenderId)).toMatchObject({
      firstEnglish, firstReadOriginal: false, title: fakeNotice("DEV", 0).title,
    });
    expect(labels.every((l) => l.counted && l.labeledContentHash === l.contentHash)).toBe(true);
  });

  it("builds the error table from the snapshot's saved labels, not from labels changed later", async () => {
    // The AI misses notice 0 (relevant, but priority LOW).
    for (let i = 0; i < 12; i++) await addAnalysis(fakeNotice("TEST", i).sourceId, i === 0 ? { priority: "LOW" } : {});
    const { snapshotId } = await run({ splits: ["TEST"] });
    const snap = await db.evalSnapshot.findUniqueOrThrow({ where: { id: snapshotId }, include: { runs: true } });
    // A person changes every TEST label after the run.
    await db.evalLabel.updateMany({ where: { split: "TEST" }, data: { label: "UNSURE", note: "changed later" } });
    const runViews: RunView[] = snap.runs.map((r) => ({
      id: r.id, startedAt: r.startedAt, config: JSON.parse(r.config), metrics: JSON.parse(r.metrics), results: JSON.parse(r.results),
    }));
    const errors = buildErrorRows(JSON.parse(snap.labels), inVariantOrder(runViews));
    const missed = errors.find((e) => e.publicationNumber === fakeNotice("TEST", 0).sourceId)!;
    expect(missed).toMatchObject({ label: "WORTH_REVIEWING", llmPriority: "LOW", llmExplanation: `Fake explanation for ${fakeNotice("TEST", 0).sourceId}` });
    expect(errors.every((e) => e.label !== "UNSURE" && e.note !== "changed later")).toBe(true);
  });

  it("uses blind choices for TEST metrics and DEV tuning and freezes later edits separately", async () => {
    await db.evalLabel.updateMany({ data: { label: "UNSURE", labelChanges: 1, reviewStatus: "CHANGED" } });
    const { runs, snapshotId } = await run({ splits: ["TEST"] });
    expect(runs.find(r => r.config.family === "SEMANTIC")!.config.devTuning?.n).toBe(12);
    expect(runs.find(r => r.config.family === "KEYWORD")!.metrics).toMatchObject({ n: 12, relevantTotal: 6 });
    const labels: SnapshotLabel[] = JSON.parse((await db.evalSnapshot.findUniqueOrThrow({ where: { id: snapshotId } })).labels);
    expect(labels.filter(l => l.counted)).toHaveLength(12);
    expect(labels.every(l => l.counted === (l.split === "TEST") && l.label === l.firstLabel && l.latestLabel === "UNSURE" && l.labelChanges === 1)).toBe(true);
  });

  it("marks the snapshot FAILED when a run crashes, so the page never shows it", async () => {
    // A broken catalog makes the keyword method throw half-way through the snapshot.
    await expect(run({ families: ["KEYWORD"], catalog: [null as unknown as Capability] })).rejects.toThrow();
    const snaps = await db.evalSnapshot.findMany({});
    expect(snaps.map((s) => s.status)).toEqual(["FAILED"]);
  });
});

describe("finding 3: labels are bound to the text they were given on", () => {
  it("does not count a label whose notice text changed afterwards", async () => {
    const changed = fakeNotice("TEST", 0);
    await db.tender.update({ where: { id: ids[changed.sourceId] }, data: { analysisText: "New text", contentHash: hash("New text") } });
    await expect(run()).rejects.toThrow(/Content drift/);
    expect(await db.evalSnapshot.count()).toBe(0);
  });

  it("excludes blind decisions bound to another revision, even when the latest label matches the current text", async () => {
    for (let i = 0; i < 3; i++) {
      await db.evalLabel.updateMany({ where: { tenderId: ids[fakeNotice("TEST", i).sourceId] }, data: { firstContentHash: hash(`older ${i}`) } });
    }
    await expect(run({ splits: ["TEST"] })).rejects.toThrow(/Only 9 confirmed/);
    expect(await db.evalSnapshot.count()).toBe(0);
  });
});

describe("finding 5: dataset membership is checked before a run", () => {
  it("refuses when the database has a row that is not in the definition or a wrong split", async () => {
    const extra = await db.tender.create({
      data: { source: "TED", sourceId: "999999-2026", title: "Fake extra", analysisText: "x", contentHash: hash("x") },
    });
    await db.evalLabel.create({ data: { tenderId: extra.id, split: "TEST", datasetVersion: "v1" } });
    await expect(run({ splits: ["TEST"] })).rejects.toThrow(EvalRefusedError);
    await expect(run({ splits: ["TEST"] })).rejects.toThrow(/999999-2026 has a label row in v1 but is not in its definition/);

    await db.evalLabel.deleteMany({ where: { tenderId: extra.id } });
    await db.evalLabel.update({ where: { tenderId_datasetVersion: { tenderId: ids[fakeNotice("TEST", 0).sourceId], datasetVersion: "v1" } }, data: { split: "DEV" } });
    await expect(run({ splits: ["TEST"] })).rejects.toThrow(/is TEST in the definition but DEV in the database/);
  });

  it("ignores rows of other dataset versions (also for the same notice)", async () => {
    const tenderId = ids[fakeNotice("TEST", 0).sourceId];
    await db.evalLabel.create({ data: { tenderId, split: "DEV", datasetVersion: "v0-old", label: "UNSURE" } });
    const { runs } = await run({ splits: ["TEST"], families: ["KEYWORD"], datasetVersion: "v1" });
    expect((runs[0].metrics as RunMetrics).n).toBe(12);
  });

  it("refuses scoring when the archived text has drifted", async () => {
    const file = recordsFile("v1", t.dir);
    const archive: RecordArchive = JSON.parse(readFileSync(file, "utf8"));
    archive.records[0].analysisText += " amended";
    writeFileSync(file, JSON.stringify(archive));
    await expect(run()).rejects.toThrow(/Invalid archive/);
    expect(await db.evalSnapshot.count()).toBe(0);
  });

  it("refuses when there is no definition file", async () => {
    await expect(run({ datasetDir: path.join(t.dir, "nowhere") })).rejects.toThrow(/No definition file for dataset v1/);
  });
});

describe("finding 6: test data is only used in test mode", () => {
  it("never picks the e2e test dataset unless EVAL_TEST_MODE=1", async () => {
    const tender = await db.tender.create({ data: { source: "E2E_TEST", sourceId: "E2E-1", title: "Fake", contentHash: "h", dataCategory: "SYNTHETIC" } });
    await db.evalLabel.create({ data: { tenderId: tender.id, split: "TEST", datasetVersion: "e2e-test" } });
    expect(await currentDatasetVersion(db, {})).toBe("v1");
    expect(await currentDatasetVersion(db, { EVAL_TEST_MODE: "1" })).toBe("v1");
    await expect(run({ datasetVersion: "e2e-test" })).rejects.toThrow(/test mode and e2e.db/);
    expect(await currentDatasetVersion(db, { EVAL_TEST_MODE: "1", DATABASE_URL: "file:e2e.db" })).toBe("e2e-test");
  });

  it("picks the highest real version", async () => {
    const tenderId = ids[fakeNotice("TEST", 0).sourceId];
    await db.evalLabel.create({ data: { tenderId, split: "TEST", datasetVersion: "v2" } });
    await db.evalLabel.create({ data: { tenderId, split: "TEST", datasetVersion: "v10" } });
    expect(await currentDatasetVersion(db, {})).toBe("v10");
  });
});

describe("finding 7: semantic setup cost is apart from TEST scoring cost", () => {
  it("reports catalog + DEV embeddings as one-off setup and only TEST texts as scoring", async () => {
    const { runs } = await run({ splits: ["TEST"], families: ["SEMANTIC"] });
    const m = runs[0].metrics as RunMetrics;
    expect(m.cost.setup).toBeDefined();
    expect(m.cost.setup!.what).toMatch(/Catalog embeddings .* and DEV embeddings \(12 notices\)/);
    expect(m.cost.note).toMatch(/for the 12 TEST notices/);
    const testBytes = [...Array(12).keys()].reduce((s, i) => s + Buffer.byteLength(embeddingText(fakeNotice("TEST", i).text)), 0);
    expect(m.cost.note).toContain(`${testBytes} tokens`);
    expect(m.cost.setup!.note).not.toContain(`${testBytes} tokens`);
  });
});
