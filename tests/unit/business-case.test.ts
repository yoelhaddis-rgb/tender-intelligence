import { describe, expect, it } from "vitest";
import { calculate, measuredUnitCost } from "@/lib/business-case/model";

const inputs = { volume: 200, relevant: 4, manual: 6, flagged: 20, review: 3, hourly: 50, weeks: 46 };

describe("business case", () => {
  it("values staff capacity and subtracts AI usage at annual volume", () => {
    expect(calculate(inputs, 0.01)).toEqual({ relevantNotices: 8, manualHours: 20, reviewHours: 2,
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
  it("counts all known charges per distinct notice and withholds incomplete samples", () => {
    const row = { tenderId: "a", status: "SETTLED", costEur: 1 };
    expect(measuredUnitCost([row, row, { ...row, tenderId: "b" }])).toBe(1.5);
    expect(measuredUnitCost([])).toBeNull();
    for (const status of ["RESERVED", "FAILED_UNKNOWN_CHARGE"]) {
      expect(measuredUnitCost([row, { ...row, status }])).toBeNull();
    }
  });
});
