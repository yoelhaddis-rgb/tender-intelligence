import { describe, expect, it } from "vitest";
import { calculate, fields, measuredPaidEquivalentUnitCost, measuredUnitCost, scenarios } from "@/lib/business-case/model";

const inputs = { volume: 200, relevant: 4, manual: 6, flagged: 20, review: 3, glance: 0, hourly: 50, weeks: 46 };

describe("business case", () => {
  it("values staff capacity and subtracts AI usage at annual volume", () => {
    expect(calculate(inputs, 0.01)).toEqual({ relevantNotices: 8, manualHours: 20, reviewHours: 2, glanceHours: 0,
      hoursReleased: 18, annualValue: 41400, annualCost: 92, afterAiCost: 41308 });
  });
  it("keeps losses and distinguishes missing usage from free usage", () => {
    const result = calculate({ ...inputs, manual: 0 }, null);
    expect(result.hoursReleased).toBe(-2);
    expect(result.annualValue).toBe(-4600);
    expect(result.annualCost).toBeNull();
    expect(result.afterAiCost).toBeNull();
    expect(calculate(inputs, 0).annualCost).toBe(0);
  });
  it("counts a quick glance at every notice the AI did not flag", () => {
    // 160 non-flagged notices × 30 s = 80 minutes.
    const result = calculate({ ...inputs, glance: 30 }, 0);
    expect(result.glanceHours).toBeCloseTo(80 / 60);
    expect(result.hoursReleased).toBeCloseTo(20 - 2 - 80 / 60);
    // When every notice is flagged there is nothing left to glance at.
    expect(calculate({ ...inputs, glance: 30, flagged: 100 }, 0).glanceHours).toBe(0);
  });
  it("gives the documented results for the three default scenarios", () => {
    const defaults = (index: number) => Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.defaults[index]])) as typeof inputs;
    const released = scenarios.map((_, index) => calculate(defaults(index), 0));
    expect(released[0].hoursReleased).toBeCloseTo(-3.25);
    expect(released[1].hoursReleased).toBeCloseTo(13.333, 2);
    expect(released[1].annualValue).toBeCloseTo(32506.67, 1);
    expect(released[2].hoursReleased).toBeCloseTo(59.917, 2);
  });
  it("counts all known charges per distinct notice and withholds incomplete samples", () => {
    const row = { tenderId: "a", status: "SETTLED", costEur: 1 };
    expect(measuredUnitCost([row, row, { ...row, tenderId: "b" }])).toBe(1.5);
    expect(measuredUnitCost([])).toBeNull();
    for (const status of ["RESERVED", "FAILED_UNKNOWN_CHARGE"]) {
      expect(measuredUnitCost([row, { ...row, status }])).toBeNull();
    }
  });
  it("reports the paid-tier equivalent separately from money actually charged", () => {
    const row = { tenderId: "a", status: "SETTLED", costEur: 0, paidEquivalentEur: 0.002 };
    const rows = [row, { ...row, tenderId: "b", paidEquivalentEur: 0.001 }, { tenderId: "b", status: "FAILED_NO_CHARGE", costEur: 0, paidEquivalentEur: null }];
    expect(measuredUnitCost(rows)).toBe(0);
    expect(measuredPaidEquivalentUnitCost(rows)).toBeCloseTo(0.0015);
    expect(measuredPaidEquivalentUnitCost([{ ...row, paidEquivalentEur: null }])).toBeNull();
    expect(measuredPaidEquivalentUnitCost([])).toBeNull();
  });
});
