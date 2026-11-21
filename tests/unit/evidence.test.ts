import { describe, expect, it } from "vitest";
import { splitWithEvidence } from "@/lib/tenders/evidence";

const TEXT = "The city wants a membrane bioreactor with ultrafiltration modules. Offers are due in May.";

describe("splitWithEvidence", () => {
  it("returns one plain piece when there are no quotes", () => {
    const result = splitWithEvidence(TEXT, []);
    expect(result.segments).toEqual([{ text: TEXT, ids: [], endsFor: [] }]);
    expect(result.foundIds).toEqual([]);
  });

  it("returns no pieces for empty text", () => {
    expect(splitWithEvidence("", [{ id: 1, quote: "x" }]).segments).toEqual([]);
  });

  it("splits text before, inside and after an exact quote", () => {
    const result = splitWithEvidence(TEXT, [{ id: 1, quote: "membrane bioreactor" }]);
    expect(result.segments.map((s) => s.text)).toEqual([
      "The city wants a ",
      "membrane bioreactor",
      " with ultrafiltration modules. Offers are due in May.",
    ]);
    expect(result.segments[1]).toMatchObject({ ids: [1], endsFor: [1] });
    expect(result.segments[0].ids).toEqual([]);
    expect(result.foundIds).toEqual([1]);
    expect(result.segments.map((s) => s.text).join("")).toBe(TEXT);
  });

  it("ignores case and extra whitespace when matching", () => {
    const result = splitWithEvidence(TEXT, [{ id: 1, quote: "  MEMBRANE\n  bioreactor " }]);
    expect(result.foundIds).toEqual([1]);
    const hit = result.segments.find((s) => s.ids.includes(1));
    expect(hit?.text).toBe("membrane bioreactor");
  });

  it("matches text that has line breaks or double spaces", () => {
    const messy = "Supply of  membrane\nmodules for the plant.";
    const result = splitWithEvidence(messy, [{ id: 1, quote: "membrane modules" }]);
    expect(result.foundIds).toEqual([1]);
    expect(result.segments.find((s) => s.ids.includes(1))?.text).toBe("membrane\nmodules");
    expect(result.segments.map((s) => s.text).join("")).toBe(messy);
  });

  it("does not mark quotes that are missing from the text", () => {
    const result = splitWithEvidence(TEXT, [
      { id: 1, quote: "sewage pump" },
      { id: 2, quote: "Offers are due" },
    ]);
    expect(result.foundIds).toEqual([2]);
    expect(result.segments.flatMap((s) => s.ids)).toEqual([2]);
  });

  it("ignores empty quotes", () => {
    const result = splitWithEvidence(TEXT, [{ id: 1, quote: "   " }]);
    expect(result.foundIds).toEqual([]);
    expect(result.segments).toHaveLength(1);
  });

  it("handles overlapping quotes and keeps every number", () => {
    const result = splitWithEvidence(TEXT, [
      { id: 1, quote: "membrane bioreactor with ultrafiltration" },
      { id: 2, quote: "bioreactor with ultrafiltration modules" },
    ]);
    expect(result.foundIds).toEqual([1, 2]);
    const covered = result.segments.filter((s) => s.ids.length > 0);
    expect(covered.map((s) => s.text)).toEqual([
      "membrane ",
      "bioreactor with ultrafiltration",
      " modules",
    ]);
    expect(covered[1].ids).toEqual([1, 2]);
    expect(result.segments.flatMap((s) => s.endsFor).sort()).toEqual([1, 2]);
    expect(result.segments.map((s) => s.text).join("")).toBe(TEXT);
  });

  it("handles two quotes that end at the same place", () => {
    const result = splitWithEvidence(TEXT, [
      { id: 1, quote: "ultrafiltration modules" },
      { id: 2, quote: "modules" },
    ]);
    const last = result.segments.find((s) => s.endsFor.length > 0);
    expect(last?.endsFor.sort()).toEqual([1, 2]);
  });

  it("never turns text into markup", () => {
    const hostile = 'Use <script>alert("x")</script> and a <b>pump</b>.';
    const result = splitWithEvidence(hostile, [{ id: 1, quote: "<b>pump</b>" }]);
    expect(result.segments.find((s) => s.ids.includes(1))?.text).toBe("<b>pump</b>");
    expect(result.segments.map((s) => s.text).join("")).toBe(hostile);
  });
});
