import { describe, expect, it } from "vitest";
import { syntheticTenders } from "@/fixtures/synthetic-tenders";
import { splitWithEvidence } from "@/lib/tenders/evidence";
import { assessmentSchema } from "@/lib/tenders/types";

describe("synthetic fixtures", () => {
  it("has unique SYN ids", () => {
    const ids = syntheticTenders.map((t) => t.sourceId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^SYN-\d{3}$/);
  });

  it("every simulated analysis fits the output shape", () => {
    for (const tender of syntheticTenders) {
      if (tender.analysis) expect(assessmentSchema.safeParse(tender.analysis).success, tender.sourceId).toBe(true);
    }
  });

  it("every evidence quote is an exact piece of the description", () => {
    for (const tender of syntheticTenders) {
      for (const match of tender.analysis?.matches ?? []) {
        expect(tender.description, `${tender.sourceId}: ${match.evidenceQuote}`).toContain(match.evidenceQuote);
        expect(match.evidenceVerified).toBe(true);
      }
    }
  });

  it("highlights every fixture quote with the splitter", () => {
    for (const tender of syntheticTenders) {
      const matches = tender.analysis?.matches ?? [];
      const split = splitWithEvidence(
        tender.description,
        matches.map((m, i) => ({ id: i + 1, quote: m.evidenceQuote })),
      );
      expect(split.foundIds).toHaveLength(matches.length);
    }
  });

  it("has analyses for about seven tenders and some without", () => {
    const analysed = syntheticTenders.filter((t) => t.analysis).length;
    expect(analysed).toBe(7);
    expect(syntheticTenders.length).toBeGreaterThan(analysed);
  });
});
