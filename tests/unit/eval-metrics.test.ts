import { describe, expect, it } from "vitest";
import { computeMetrics, countScorableLabels, tuneThreshold, wilsonInterval, type ScoredItem } from "@/lib/evaluation/metrics";

const item = (id: string, label: string | null, predicted: ScoredItem["predicted"], reviewStatus = "CONFIRMED"): ScoredItem => ({
  tenderId: id, label, predicted, reviewStatus,
});

describe("wilsonInterval", () => {
  it("matches a hand-computed value (9 of 10)", () => {
    const ci = wilsonInterval(9, 10)!;
    expect(ci.low).toBeCloseTo(0.5958, 3);
    expect(ci.high).toBeCloseTo(0.9821, 3);
  });

  it("stays inside 0..1 at the edges", () => {
    const zero = wilsonInterval(0, 5)!;
    const all = wilsonInterval(5, 5)!;
    expect(zero.low).toBe(0);
    expect(zero.high).toBeGreaterThan(0.4);
    expect(all.high).toBe(1);
    expect(all.low).toBeLessThan(0.6);
  });

  it("returns null for n = 0 and rejects impossible input", () => {
    expect(wilsonInterval(0, 0)).toBeNull();
    expect(() => wilsonInterval(3, 2)).toThrow();
    expect(() => wilsonInterval(-1, 2)).toThrow();
  });
});

describe("computeMetrics", () => {
  it("counts TP/TN/FP/FN, precision, recall, F1 and the must-read share", () => {
    const m = computeMetrics([
      item("a", "WORTH_REVIEWING", "WORTH_REVIEWING"),
      item("b", "WORTH_REVIEWING", "NOT_RELEVANT"),
      item("c", "NOT_RELEVANT", "WORTH_REVIEWING"),
      item("d", "NOT_RELEVANT", "NOT_RELEVANT"),
      item("e", "NOT_RELEVANT", "NOT_RELEVANT", "CHANGED"),
    ]);
    expect([m.tp, m.fn, m.fp, m.tn, m.n]).toEqual([1, 1, 1, 2, 5]);
    expect(m.precision.value).toBe(0.5);
    expect(m.recall.value).toBe(0.5);
    expect(m.f1.value).toBe(0.5);
    expect(m.mustRead).toMatchObject({ numerator: 2, denominator: 5, value: 0.4 });
    expect(m.missedTenderIds).toEqual(["b"]);
    expect(m.falsePositiveTenderIds).toEqual(["c"]);
    expect(m.relevantTotal).toBe(2);
    expect(m.recall.ci95).not.toBeNull();
  });

  it("leaves out UNSURE, unconfirmed and unpredicted items and counts them", () => {
    const m = computeMetrics([
      item("a", "UNSURE", "WORTH_REVIEWING"),
      item("b", "WORTH_REVIEWING", "WORTH_REVIEWING", "SUGGESTED"),
      item("c", null, "WORTH_REVIEWING", "SUGGESTED"),
      item("d", "WORTH_REVIEWING", null),
      item("e", "WORTH_REVIEWING", "WORTH_REVIEWING"),
    ]);
    expect(m.n).toBe(1);
    expect(m.excludedUnsure).toBe(1);
    expect(m.excludedUnconfirmed).toBe(2);
    expect(m.excludedNoPrediction).toBe(1);
  });

  it("returns null with a reason when precision is undefined (nothing flagged)", () => {
    const m = computeMetrics([item("a", "WORTH_REVIEWING", "NOT_RELEVANT"), item("b", "NOT_RELEVANT", "NOT_RELEVANT")]);
    expect(m.precision.value).toBeNull();
    expect(m.precision.ci95).toBeNull();
    expect(m.precision.reason).toMatch(/flagged no tender/);
    expect(m.recall.value).toBe(0);
    expect(m.f1.value).toBe(0);
  });

  it("returns null with a reason when recall and F1 are undefined (no relevant tender)", () => {
    const m = computeMetrics([item("a", "NOT_RELEVANT", "NOT_RELEVANT")]);
    expect(m.recall.value).toBeNull();
    expect(m.recall.reason).toMatch(/no relevant tender/);
    expect(m.f1.value).toBeNull();
    expect(m.f1.reason).toBeTruthy();
  });

  it("handles an empty list", () => {
    const m = computeMetrics([]);
    expect(m.n).toBe(0);
    expect(m.mustRead.value).toBeNull();
  });
});

describe("countScorableLabels", () => {
  it("counts only confirmed binary labels", () => {
    expect(countScorableLabels([
      { label: "WORTH_REVIEWING", reviewStatus: "CONFIRMED" },
      { label: "NOT_RELEVANT", reviewStatus: "CHANGED" },
      { label: "UNSURE", reviewStatus: "CONFIRMED" },
      { label: null, reviewStatus: "SUGGESTED" },
    ])).toBe(2);
  });
});

describe("tuneThreshold", () => {
  it("picks the F1-best threshold and prefers the lower one on ties", () => {
    const t = tuneThreshold([
      { score: 0.9, label: "WORTH_REVIEWING" },
      { score: 0.8, label: "WORTH_REVIEWING" },
      { score: 0.7, label: "NOT_RELEVANT" },
      { score: 0.6, label: "NOT_RELEVANT" },
    ])!;
    expect(t.threshold).toBe(0.8);
    expect(t.f1).toBe(1);
  });

  it("returns null without positives", () => {
    expect(tuneThreshold([{ score: 0.5, label: "NOT_RELEVANT" }])).toBeNull();
    expect(tuneThreshold([])).toBeNull();
  });
});
