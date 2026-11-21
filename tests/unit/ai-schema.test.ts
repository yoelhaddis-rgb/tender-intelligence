import { describe, expect, it } from "vitest";
import {
  ANALYSIS_OUTPUT_JSON_SCHEMA,
  parseAnalysisOutput,
  PROVIDER_JSON_SCHEMA,
  type AnalysisOutput,
} from "@/lib/ai/schema";

const VALID_OUTPUT: AnalysisOutput = {
  summary: "The buyer procures a membrane bioreactor for an industrial wastewater plant.",
  priority: "HIGH",
  opportunityType: "DIRECT",
  suggestedBrand: "Wilo Martin",
  matches: [
    {
      capabilityId: "martin-mbr-filter-modules",
      capability: "MBR filter modules (ultrafiltration)",
      brand: "Wilo Martin",
      reason: "The buyer asks for submerged ultrafiltration modules.",
      evidenceQuote: "Supply of submerged ultrafiltration membrane modules",
      requirementRef: "Lot 1",
    },
  ],
  missingInformation: ["Design flow"],
  riskFactors: [],
  reasonsMightBeIrrelevant: [],
  explanation: "This is a direct MBR request.",
  recommendedAction: "Ask an MBR expert to check the lot.",
};

describe("analysis output schema", () => {
  it("rejects confidence percentages and accepts quantities from the notice", () => {
    expect(parseAnalysisOutput(JSON.stringify({ ...VALID_OUTPUT, explanation: "95% confident" })).ok).toBe(false);
    expect(parseAnalysisOutput(JSON.stringify({ ...VALID_OUTPUT, explanation: "400 m³/h for 60,000 PE" })).ok).toBe(true);
  });

  it("accepts a valid output", () => {
    const r = parseAnalysisOutput(JSON.stringify(VALID_OUTPUT));
    expect(r.ok).toBe(true);
  });

  it("accepts JSON wrapped in a code fence and a null brand", () => {
    const r = parseAnalysisOutput("```json\n" + JSON.stringify({ ...VALID_OUTPUT, suggestedBrand: null }) + "\n```");
    expect(r.ok).toBe(true);
  });

  it("rejects an unknown priority", () => {
    const r = parseAnalysisOutput(JSON.stringify({ ...VALID_OUTPUT, priority: "VERY_HIGH" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("priority");
  });

  it("rejects a summary longer than 600 characters", () => {
    const r = parseAnalysisOutput(JSON.stringify({ ...VALID_OUTPUT, summary: "x".repeat(601) }));
    expect(r.ok).toBe(false);
  });

  it("strips extra numeric confidence fields", () => {
    const r = parseAnalysisOutput(JSON.stringify({ ...VALID_OUTPUT, confidence: 0.93 }));
    expect(r.ok).toBe(true); // extra keys are stripped by zod, never stored as confidence
    if (r.ok) expect("confidence" in r.data).toBe(false);
  });

  it("rejects non-JSON text", () => {
    const r = parseAnalysisOutput("Sure! Here is my analysis: HIGH");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/not valid JSON/);
  });

  it("rejects a match without an evidence quote", () => {
    const bad = { ...VALID_OUTPUT, matches: [{ ...VALID_OUTPUT.matches[0], evidenceQuote: "" }] };
    expect(parseAnalysisOutput(JSON.stringify(bad)).ok).toBe(false);
  });

  it("has no numeric fields in the JSON schema", () => {
    expect(JSON.stringify(ANALYSIS_OUTPUT_JSON_SCHEMA)).not.toMatch(/"type":"(number|integer)"/);
  });

  it("only uses keywords that the provider accepts", () => {
    const text = JSON.stringify(PROVIDER_JSON_SCHEMA);
    expect(text).not.toContain("maxLength");
    expect(text).not.toContain("$schema");
    expect(text).toContain('"summary"');
  });
});
