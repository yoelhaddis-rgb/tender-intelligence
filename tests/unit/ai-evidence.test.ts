import { describe, expect, it } from "vitest";
import { isQuoteInSource, normalizeForEvidence, verifyEvidence } from "@/lib/ai/evidence";
import type { AnalysisOutput } from "@/lib/ai/schema";

const GERMAN = `II.1.4) Kurze Beschreibung:
Lieferung und Einbau einer Wirbeldrossel als Drosselorgan im Drosselschacht.
Neubau eines Regenüber-
laufbeckens mit Füllstandsmessung (Ultraschall).
Der Auftraggeber verlangt „Spülkippen“ – keine Spülschieber.`;

describe("normalizeForEvidence", () => {
  it("joins words hyphenated at a line break and collapses whitespace", () => {
    expect(normalizeForEvidence("Regenüber-\nlaufbecken  mit\n\nFüllstand")).toBe("regenüberlaufbecken mit füllstand");
  });

  it("keeps a real hyphen before a capital letter after a line break", () => {
    expect(normalizeForEvidence("MBR-\nAnlage")).toBe("mbr-anlage");
  });

  it("maps smart quotes and dashes to plain ones", () => {
    expect(normalizeForEvidence("„Spülkippen“ – keine")).toBe('"spülkippen" - keine');
  });
});

describe("isQuoteInSource", () => {
  it("finds an exact German quote with umlauts", () => {
    expect(isQuoteInSource("Lieferung und Einbau einer Wirbeldrossel als Drosselorgan", GERMAN)).toBe(true);
  });

  it("ignores case differences", () => {
    expect(isQuoteInSource("LIEFERUNG UND EINBAU EINER WIRBELDROSSEL", GERMAN)).toBe(true);
  });

  it("matches across line breaks and hyphenation", () => {
    expect(isQuoteInSource("Neubau eines Regenüberlaufbeckens mit Füllstandsmessung", GERMAN)).toBe(true);
  });

  it("matches decomposed umlauts (NFD) against composed text", () => {
    const nfd = "Füllstandsmessung (Ultraschall)".normalize("NFD");
    expect(isQuoteInSource(nfd, GERMAN)).toBe(true);
  });

  it("treats straight and smart quotes / dashes as equal", () => {
    expect(isQuoteInSource('verlangt "Spülkippen" - keine Spülschieber', GERMAN)).toBe(true);
  });

  it("rejects stitched and cross-sentence quotes", () => {
    expect(isQuoteInSource("Lieferung und Einbau … im Drosselschacht", GERMAN)).toBe(false);
    expect(isQuoteInSource("Supply control panels. No pumps", "Supply control panels. No pumps are required.")).toBe(false);
    expect(isQuoteInSource("Supply...pumps", "Supply cleaning materials. No pumps are required.")).toBe(false);
    expect(isQuoteInSource("control panels Buyer", "Title: control panels\nBuyer: Example")).toBe(false);
    expect(isQuoteInSource("pumps", "Supply pumps.")).toBe(false);
    expect(isQuoteInSource("supply control panels", "Resupply control panels.")).toBe(false);
    expect(isQuoteInSource("im Drosselschacht … Lieferung und Einbau", GERMAN)).toBe(false);
  });

  it("rejects a paraphrase", () => {
    expect(isQuoteInSource("Supply and installation of a vortex throttle", GERMAN)).toBe(false);
    expect(isQuoteInSource("Einbau einer Wirbeldrossel im Drosselschacht", GERMAN)).toBe(false);
  });

  it("rejects empty or very short quotes", () => {
    expect(isQuoteInSource("", GERMAN)).toBe(false);
    expect(isQuoteInSource("der", GERMAN)).toBe(false);
  });
});

describe("verifyEvidence", () => {
  const base: AnalysisOutput = {
    summary: "s",
    priority: "HIGH",
    opportunityType: "INDIRECT",
    suggestedBrand: "Wilo Steinhardt",
    matches: [
      {
        capabilityId: "steinhardt-flow-regulation",
        capability: "Flow regulators",
        brand: "Wilo Steinhardt",
        reason: "r",
        evidenceQuote: "Supply of a vortex flow regulator",
      },
    ],
    missingInformation: [],
    riskFactors: [],
    reasonsMightBeIrrelevant: [],
    explanation: "e",
    recommendedAction: "a",
  };

  it("flags HIGH with zero verified quotes but keeps the priority", () => {
    const check = verifyEvidence(base, GERMAN);
    expect(check.verifiedCount).toBe(0);
    expect(check.matches[0].evidenceVerified).toBe(false);
    expect(check.evidenceWarning).toBeDefined();
    expect(base.priority).toBe("HIGH");
  });

  it("has no warning when a quote is verified", () => {
    const ok = { ...base, matches: [{ ...base.matches[0], evidenceQuote: "Wirbeldrossel als Drosselorgan" }] };
    const check = verifyEvidence(ok, GERMAN);
    expect(check.verifiedCount).toBe(1);
    expect(check.evidenceWarning).toBeUndefined();
  });

  it("does not warn for MEDIUM without quotes", () => {
    expect(verifyEvidence({ ...base, priority: "MEDIUM" }, GERMAN).evidenceWarning).toBeUndefined();
  });
});
