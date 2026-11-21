import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { writeFileSync } from "node:fs";
import { datasetFile } from "@/lib/evaluation/definition";
import { saveLabel as persistLabel } from "@/lib/evaluation/labels";
import { createEvalTestDb, hash } from "../support/eval-db";

// TEST DATA ONLY: made-up notices in a temp database (never prisma/dev.db).
let t: ReturnType<typeof createEvalTestDb>;
let db: PrismaClient;
let tenderId: string;
let queries: typeof import("@/lib/evaluation/queries");
const before = process.env.DATABASE_URL;

beforeAll(async () => {
  t = createEvalTestDb("eval-labels-test");
  db = t.db;
  // The page queries use the shared client; point it at the temp database before it is created.
  process.env.DATABASE_URL = t.url;
  writeFileSync(datasetFile("v1", t.dir), JSON.stringify({ datasetVersion: "v1", items: [
    { publicationNumber: "100001-2026", split: "TEST", contentHash: hash("Fake text Regenüberlaufbecken") },
  ] }));
  queries = await import("@/lib/evaluation/queries");
});

afterAll(async () => {
  process.env.DATABASE_URL = before;
  await t.close();
});

beforeEach(async () => {
  await db.evalLabel.deleteMany({});
  await db.tender.deleteMany({});
  const tender = await db.tender.create({
    data: { source: "TED", sourceId: "100001-2026", title: "Fake notice", analysisText: "Fake text Regenüberlaufbecken", contentHash: hash("Fake text Regenüberlaufbecken") },
  });
  tenderId = tender.id;
  await db.evalLabel.create({
    data: {
      tenderId, split: "TEST", datasetVersion: "v1", suggestedLabel: "WORTH_REVIEWING", rationale: "Fake hint rationale.",
      evidence: JSON.stringify([{ term: "Regenüberlaufbecken", match: "Regenüberlaufbecken", capabilityId: "x", capabilityName: "X", brand: "Y", snippet: "…", strength: "strong" }]),
    },
  });
});

const saveLabel = (db: PrismaClient, input: Parameters<typeof persistLabel>[1]) => persistLabel(db, input, new Date(), t.dir);

const input = (label: "WORTH_REVIEWING" | "NOT_RELEVANT" | "UNSURE", revision = 0) => ({ contentHash: hash("Fake text Regenüberlaufbecken"), revision, tenderId, datasetVersion: "v1", label, labeler: "Tester", note: "" });

describe("finding 4: blind first label", () => {
  it("does not send the suggestion to the labelling page before the first label is saved", async () => {
    const data = await queries.getLabelingData();
    expect(data.items).toHaveLength(1);
    expect(data.items[0].suggestion).toBeNull();
    expect(JSON.stringify(data.items[0])).not.toContain("Fake hint rationale");
    expect(JSON.stringify(data.items[0])).not.toContain("WORTH_REVIEWING");
  });

  it("returns and shows the suggestion only after saving, and keeps the first label", async () => {
    const first = await saveLabel(db, input("NOT_RELEVANT"));
    expect(first.ok && first.saved).toMatchObject({ label: "NOT_RELEVANT", firstLabel: "NOT_RELEVANT", reviewStatus: "CONFIRMED" });
    expect(first.ok && first.saved.suggestion.suggestedLabel).toBe("WORTH_REVIEWING");

    const data = await queries.getLabelingData();
    expect(data.items[0].suggestion?.rationale).toBe("Fake hint rationale.");

    // Changed after seeing the hint: CHANGED relative to the person's OWN first label.
    expect((await saveLabel(db, input("WORTH_REVIEWING"))).ok).toBe(false);
    const second = await saveLabel(db, input("WORTH_REVIEWING", 1));
    expect(second.ok && second.saved).toMatchObject({ label: "WORTH_REVIEWING", firstLabel: "NOT_RELEVANT", reviewStatus: "CHANGED" });
    expect((await saveLabel(db, input("UNSURE", 1))).ok).toBe(false);
    const back = await saveLabel(db, input("NOT_RELEVANT", 2));
    expect(back.ok && back.saved.reviewStatus).toBe("CONFIRMED");
    const row = await db.evalLabel.findFirstOrThrow({ where: { tenderId } });
    expect(row.labelChanges).toBe(2);
    expect((await queries.getEvaluationData()).progress.edited).toEqual({ DEV: 0, TEST: 1 });
    expect(row.firstLabel).toBe("NOT_RELEVANT");
    expect(row.firstLabeledAt).not.toBeNull();
    // The assistant fields are never touched.
    expect(row.suggestedLabel).toBe("WORTH_REVIEWING");
  });

  it("rejects a stale translation and keeps the first blind wording after a correction", async () => {
    const data = { tenderId, sourceHash: input("UNSURE").contentHash, model: "fixture", title: "Recorded title", description: "Recorded description" };
    await db.noticeTranslation.create({ data });
    expect((await saveLabel(db, input("UNSURE"))).ok).toBe(false);
    const [item] = (await queries.getLabelingData()).items;
    expect(item.suggestion).toBeNull();
    expect((await saveLabel(db, { ...input("UNSURE"), englishDigest: item.englishDigest })).ok).toBe(true);
    await db.noticeTranslation.updateMany({ data: { title: "Corrected title" } });
    const [pinned] = (await queries.getLabelingData()).items;
    expect(pinned.english).toEqual(item.english);
    expect((await db.evalLabel.findFirstOrThrow()).firstReadOriginal).toBe(false);
    expect((await saveLabel(db, { ...input("NOT_RELEVANT", 1), englishDigest: item.englishDigest })).ok).toBe(true);
  });

  it("accepts exactly one concurrent first decision", async () => {
    const results = await Promise.all([saveLabel(db, input("UNSURE")), saveLabel(db, input("NOT_RELEVANT"))]);
    expect(results.filter(result => result.ok)).toHaveLength(1);
    const row = await db.evalLabel.findFirstOrThrow();
    expect(row).toMatchObject({ revision: 1, labelChanges: 0, firstLabel: row.label, firstLabelProvenance: "BLIND" });
  });

  it("keeps legacy decisions out of scoring and never promotes them on save", async () => {
    await db.evalLabel.updateMany({ data: { label: "UNSURE", firstLabelProvenance: "LEGACY_NOT_BLIND" } });
    expect((await queries.getLabelingData()).items[0].suggestion).toBeNull();
    expect((await saveLabel(db, input("NOT_RELEVANT"))).ok).toBe(false);
    expect((await db.evalLabel.findFirstOrThrow()).firstLabel).toBeNull();
  });

  it("refuses a notice that is not in that dataset version", async () => {
    const r = await saveLabel(db, { ...input("UNSURE"), datasetVersion: "v2" });
    expect(r.ok).toBe(false);
  });
});

describe("finding 3: label bound to the content hash", () => {
  it("stores the text hash and asks to check again after the text changed", async () => {
    await saveLabel(db, input("WORTH_REVIEWING"));
    expect((await db.evalLabel.findFirstOrThrow({ where: { tenderId } })).labeledContentHash).toBe(hash("Fake text Regenüberlaufbecken"));
    let data = await queries.getLabelingData();
    expect(data.items[0].textChanged).toBe(false);
    expect(data.progress.labelled).toBe(1);

    await db.tender.update({ where: { id: tenderId }, data: { analysisText: "New text", contentHash: hash("New text") } });
    data = await queries.getLabelingData();
    expect(data.items[0].textChanged).toBe(true);
    expect(data.progress).toMatchObject({ labelled: 0, textChanged: 1 });

    expect((await saveLabel(db, input("UNSURE", 1))).ok).toBe(false);
    expect((await saveLabel(db, { ...input("UNSURE", 1), contentHash: hash("New text") })).ok).toBe(false);
    expect(data.items[0].suggestion).toBeNull();
  });
});

describe("evaluation page", () => {
  it("shows no results without a COMPLETE snapshot, and ignores RUNNING or FAILED ones", async () => {
    await db.evalSnapshot.create({ data: { datasetVersion: "v1", status: "FAILED" } });
    await db.evalSnapshot.create({ data: { datasetVersion: "v1", status: "RUNNING" } });
    const data = await queries.getEvaluationData();
    expect(data.snapshot).toBeNull();
    expect(data.test).toEqual([]);
    await db.evalSnapshot.deleteMany({});
  });
});
