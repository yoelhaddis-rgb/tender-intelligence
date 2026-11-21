import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { saveLabel } from "@/lib/evaluation/labels";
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

const input = (label: "WORTH_REVIEWING" | "NOT_RELEVANT" | "UNSURE") => ({ tenderId, datasetVersion: "v1", label, labeler: "Tester", note: "" });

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
    const second = await saveLabel(db, input("WORTH_REVIEWING"));
    expect(second.ok && second.saved).toMatchObject({ label: "WORTH_REVIEWING", firstLabel: "NOT_RELEVANT", reviewStatus: "CHANGED" });
    const back = await saveLabel(db, input("NOT_RELEVANT"));
    expect(back.ok && back.saved.reviewStatus).toBe("CONFIRMED");
    const row = await db.evalLabel.findFirstOrThrow({ where: { tenderId } });
    expect(row.firstLabel).toBe("NOT_RELEVANT");
    expect(row.firstLabeledAt).not.toBeNull();
    // The assistant fields are never touched.
    expect(row.suggestedLabel).toBe("WORTH_REVIEWING");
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

    // Labelling again binds the label to the new text.
    await saveLabel(db, input("WORTH_REVIEWING"));
    data = await queries.getLabelingData();
    expect(data.items[0].textChanged).toBe(false);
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
