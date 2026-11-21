import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DatasetDefinition } from "@/lib/evaluation/build";
import {
  checkArchive, sha256, tenderDataFromArchive, toArchivedRecord, validateMembership, type RecordArchive,
} from "@/lib/evaluation/definition";
import { effectiveReviewStatus, isTextChanged, labelInputSchema, reviewStatusFor } from "@/lib/evaluation/schema";
import { latestRealVersion, nextDatasetVersion } from "@/lib/evaluation/run-types";
import { testSeedAllowed } from "@/lib/evaluation/test-guard";

const def = (items: [string, "DEV" | "TEST"][]) =>
  ({ datasetVersion: "v1", items: items.map(([p, split]) => ({ publicationNumber: p, contentHash: sha256("Text"), split, title: p, stratum: "AMBIGUOUS", reason: "" })) }) as Pick<
    DatasetDefinition,
    "datasetVersion" | "items"
  >;

describe("finding 5: dataset versions and membership", () => {
  it("never reuses a version", () => {
    expect(nextDatasetVersion([])).toBe("v1");
    expect(nextDatasetVersion(["v1"])).toBe("v2");
    expect(nextDatasetVersion(["v1", "e2e-test", "v3"])).toBe("v4");
    expect(latestRealVersion(["v2", "v10", "e2e-test"])).toBe("v10");
    expect(latestRealVersion(["e2e-test"])).toBeNull();
  });

  it("accepts exact membership and split, and names every difference", () => {
    const d = def([["1-2026", "DEV"], ["2-2026", "TEST"]]);
    expect(validateMembership(d, [{ publicationNumber: "2-2026", split: "TEST" }, { publicationNumber: "1-2026", split: "DEV" }])).toEqual([]);
    const problems = validateMembership(d, [
      { publicationNumber: "1-2026", split: "TEST" },
      { publicationNumber: "3-2026", split: "TEST" },
      { publicationNumber: "3-2026", split: "TEST" },
    ]);
    expect(problems.join(" ")).toMatch(/1-2026 is DEV in the definition but TEST/);
    expect(problems.join(" ")).toMatch(/2-2026 is in the v1 definition but has no label row/);
    expect(problems.join(" ")).toMatch(/3-2026 has a label row in v1 but is not in its definition/);
    expect(problems.join(" ")).toMatch(/3-2026 has 2 label rows/);
  });
});

describe("finding 8: archived input records", () => {
  const record = toArchivedRecord({
    sourceId: "1-2026", title: "T", description: "D", buyerName: null, buyerCountry: "DE", cpvCodes: '["45232400"]', noticeType: null,
    language: "de", publicationDate: new Date("2026-11-01T00:00:00Z"), deadline: null, estimatedValue: null, currency: null, sourceUrl: null,
    analysisText: "Text", contentHash: sha256("Text"), rawJson: '{"raw":true}',
  });
  const archive: RecordArchive = { datasetVersion: "v1", archivedAt: "", note: "", records: [record] };

  it("round-trips a record into tender data", () => {
    expect(tenderDataFromArchive(record)).toMatchObject({
      source: "TED", sourceId: "1-2026", dataCategory: "REAL_PUBLIC", cpvCodes: '["45232400"]', rawJson: '{"raw":true}', contentHash: sha256("Text"),
    });
    expect(tenderDataFromArchive(record).publicationDate?.toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });

  it("refuses an incomplete or altered archive", () => {
    expect(checkArchive(def([["1-2026", "DEV"]]), archive)).toEqual([]);
    expect(checkArchive(def([["1-2026", "DEV"], ["2-2026", "TEST"]]), archive).join(" ")).toMatch(/2-2026 is missing/);
    const altered = { ...archive, records: [{ ...record, analysisText: "Other" }] };
    expect(checkArchive(def([["1-2026", "DEV"]]), altered).join(" ")).toMatch(/does not match its content hash/);
  });

  it("the committed v1 archive holds every v1 notice with its raw TED record", () => {
    const v1 = JSON.parse(readFileSync("src/fixtures/eval/dataset-v1.json", "utf8")) as DatasetDefinition;
    const a = JSON.parse(readFileSync("src/fixtures/eval/dataset-v1-records.json", "utf8")) as RecordArchive;
    expect(v1.recordsFile).toBe("dataset-v1-records.json");
    expect(checkArchive(v1, a)).toEqual([]);
    expect(a.records).toHaveLength(48);
    expect(a.records.every((r) => r.rawJson && r.rawJson.length > 100)).toBe(true);
  });
});

describe("finding 6: test data guard", () => {
  it("needs EVAL_TEST_MODE=1 and a database file named e2e.db", () => {
    expect(testSeedAllowed({ EVAL_TEST_MODE: "1", DATABASE_URL: "file:./prisma/e2e.db" }).ok).toBe(true);
    expect(testSeedAllowed({ DATABASE_URL: "file:./prisma/e2e.db" }).ok).toBe(false);
    expect(testSeedAllowed({ EVAL_TEST_MODE: "1", DATABASE_URL: "file:./prisma/dev.db" }).ok).toBe(false);
    expect(testSeedAllowed({ EVAL_TEST_MODE: "1", DATABASE_URL: "file:./prisma/e2e.db.bak" }).ok).toBe(false);
    expect(testSeedAllowed({ EVAL_TEST_MODE: "1", DATABASE_URL: "file:./prisma/note2e.db" }).ok).toBe(false);
    expect(testSeedAllowed({ EVAL_TEST_MODE: "1" }).ok).toBe(false);
  });
});

describe("label rules", () => {
  it("review status is relative to the person's own first label", () => {
    expect(reviewStatusFor("NOT_RELEVANT", "NOT_RELEVANT")).toBe("CONFIRMED");
    expect(reviewStatusFor("WORTH_REVIEWING", "NOT_RELEVANT")).toBe("CHANGED");
    expect(reviewStatusFor("UNSURE", null)).toBe("CONFIRMED");
  });

  it("a label needs the text hash it was given on", () => {
    expect(isTextChanged({ label: "UNSURE", labeledContentHash: "a" }, "a")).toBe(false);
    expect(isTextChanged({ label: "UNSURE", labeledContentHash: "a" }, "b")).toBe(true);
    expect(isTextChanged({ label: "UNSURE", labeledContentHash: null }, "b")).toBe(true);
    expect(isTextChanged({ label: null, labeledContentHash: null }, "b")).toBe(false);
    expect(effectiveReviewStatus({ label: "UNSURE", reviewStatus: "CONFIRMED", labeledContentHash: "a" }, "b")).toBe("TEXT_CHANGED");
  });

  it("requires the dataset version when saving", () => {
    expect(labelInputSchema.safeParse({ tenderId: "a", label: "UNSURE", labeler: "x" }).success).toBe(false);
  });
});
