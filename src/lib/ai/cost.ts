import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ModelRate } from "./rates";

/**
 * Cost of one call in USD: (input tokens / 1e6) * input rate + (output tokens / 1e6) * output rate.
 * Token counts are measured (from the provider's usage data); rates are source-based.
 */
export function costUsd(inputTokens: number, outputTokens: number, rate: ModelRate): number {
  return (inputTokens / 1e6) * rate.inputPerMTokUsd + (outputTokens / 1e6) * rate.outputPerMTokUsd;
}

/** Same as costUsd, converted with the (assumed) USD to EUR factor. */
export function costEur(inputTokens: number, outputTokens: number, rate: ModelRate, usdToEur: number): number {
  return roundEur(costUsd(inputTokens, outputTokens, rate) * usdToEur);
}

/** Round to 6 decimals (a millionth of a euro) so sums stay readable. */
export function roundEur(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** One token per serialized UTF-8 byte, plus allowance for provider framing and the full output. */
export function estimateCallEur(requestBytes: number, maxOutputTokens: number, rate: ModelRate, usdToEur: number): number {
  return Math.ceil(costUsd(requestBytes + 1024, maxOutputTokens, rate) * usdToEur * 1e6) / 1e6;
}

export type BudgetDecision = { allowed: true } | { allowed: false; reason: string };

/** Pure budget rule: refuse when spent + estimate would go over the cap. */
export function checkBudget(args: { spentEur: number; estimateEur: number; capEur: number }): BudgetDecision {
  const { spentEur, estimateEur, capEur } = args;
  if (spentEur + estimateEur > capEur) {
    return {
      allowed: false,
      reason: `Budget cap reached: spent EUR ${spentEur.toFixed(4)} + next call up to EUR ${estimateEur.toFixed(4)} would exceed the cap of EUR ${capEur.toFixed(2)}.`,
    };
  }
  return { allowed: true };
}

type SumResult = { _sum: { costEur: number | null } };
/** The small part of the Prisma client that the budget guard needs (easy to mock in tests). */
export type SpendSource = {
  aiCall: { aggregate(args: { _sum: { costEur: true } }): Promise<SumResult> };
  evalRun: { aggregate(args: { _sum: { costEur: true } }): Promise<SumResult> };
};

/** Actual money spent so far: sum of AiCall.costEur and EvalRun.costEur (free-tier calls count as 0). */
export async function getSpentEur(db: SpendSource): Promise<number> {
  const [a, e] = await Promise.all([
    db.aiCall.aggregate({ _sum: { costEur: true } }),
    db.evalRun.aggregate({ _sum: { costEur: true } }),
  ]);
  return roundEur((a._sum.costEur ?? 0) + (e._sum.costEur ?? 0));
}

/** SQLite serializes writers. The test of available funds and the insert are one statement. */
type Reservation = { tenderId: string; analysisKey: string; provider: string; model: string; attempt: number };

export async function reserveCall(db: PrismaClient, call: Reservation, estimate: number, cap: number) {
  const id = randomUUID();
  const inserted = await db.$executeRaw`
    INSERT INTO AiCall (id, tenderId, analysisKey, provider, model, attempt, status, reservedEur)
    SELECT ${id}, ${call.tenderId}, ${call.analysisKey}, ${call.provider}, ${call.model},
           ${call.attempt}, 'RESERVED', ${estimate}
    WHERE ${estimate} + (SELECT TOTAL(costEur) FROM EvalRun)
      + (SELECT TOTAL(CASE WHEN status IN ('RESERVED', 'FAILED_UNKNOWN_CHARGE')
                           THEN reservedEur ELSE costEur END) FROM AiCall) <= ${cap}
  `;
  return inserted === 1 ? id : null;
}
