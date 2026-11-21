import { describe, expect, it } from "vitest";
import { getAiConfig } from "@/lib/ai/config";
import { checkBudget, costEur, costUsd, estimateCallEur, getSpentEur, type SpendSource } from "@/lib/ai/cost";
import { getRate, RATES } from "@/lib/ai/rates";

const rate = RATES["gemini-3.1-flash-lite"];

describe("cost formula", () => {
  it("uses (in/1e6)*inRate + (out/1e6)*outRate", () => {
    // 1M input tokens at 0.25 + 1M output tokens at 1.50 = 1.75 USD
    expect(costUsd(1_000_000, 1_000_000, rate)).toBeCloseTo(1.75, 10);
    expect(costUsd(3080, 603, rate)).toBeCloseTo(0.00167450, 8);
  });

  it("converts to EUR with the configured factor", () => {
    expect(costEur(1_000_000, 0, rate, 0.9)).toBeCloseTo(0.225, 10);
  });

  it("estimates with the full output limit (worst case)", () => {
    expect(estimateCallEur(4000, 4096, rate, 1)).toBeCloseTo((1000 / 1e6) * 0.25 + (4096 / 1e6) * 1.5, 8);
  });

  it("knows the default model and has a source for every rate", () => {
    expect(getRate(getAiConfig({}).model)).toBeDefined();
    for (const r of Object.values(RATES)) {
      expect(r.source).toMatch(/^https:\/\//);
      expect(r.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("budget guard", () => {
  it("allows a call that stays under the cap", () => {
    expect(checkBudget({ spentEur: 9.99, estimateEur: 0.005, capEur: 10 }).allowed).toBe(true);
  });

  it("refuses a call that would go over the cap", () => {
    const d = checkBudget({ spentEur: 9.998, estimateEur: 0.005, capEur: 10 });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toMatch(/Budget cap/);
  });

  it("sums Analysis.costEur and EvalRun.costEur from the database", async () => {
    const db: SpendSource = {
      analysis: { aggregate: async () => ({ _sum: { costEur: 1.25 } }) },
      evalRun: { aggregate: async () => ({ _sum: { costEur: 0.5 } }) },
    };
    expect(await getSpentEur(db)).toBeCloseTo(1.75, 10);
  });

  it("treats an empty database as zero spend", async () => {
    const db: SpendSource = {
      analysis: { aggregate: async () => ({ _sum: { costEur: null } }) },
      evalRun: { aggregate: async () => ({ _sum: { costEur: null } }) },
    };
    expect(await getSpentEur(db)).toBe(0);
  });
});

describe("config", () => {
  it("defaults to recorded mode and the verified Gemini model", () => {
    const c = getAiConfig({});
    expect(c.mode).toBe("recorded");
    expect(c.model).toBe("gemini-3.1-flash-lite");
    expect(c.usdToEur).toBe(1);
  });

  it("treats OpenAI as paid and uses its default model", () => {
    const c = getAiConfig({ AI_PROVIDER: "openai", AI_BILLING_TIER: "free" });
    expect(c.billingTier).toBe("paid");
    expect(c.model).toBe("gpt-6-luna");
  });

  it("ignores empty strings from .env", () => {
    expect(getAiConfig({ AI_MODEL: "", AI_BUDGET_CAP_EUR: "" }).budgetCapEur).toBe(10);
  });
});
