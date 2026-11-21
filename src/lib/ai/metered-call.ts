import type { PrismaClient } from "@/generated/prisma/client";
import { estimateCallEur, reserveCall, costUsd } from "./cost";
import type { ModelRate } from "./rates";
import { ProviderError, type AnalysisInput, type AnalysisResult } from "./providers/types";

export class BudgetLimitError extends Error {}

export async function meteredCall(db: PrismaClient, call: Parameters<typeof reserveCall>[1],
  request: AnalysisInput, rate: ModelRate, usdToEur: number, cap: number, paysMoney: boolean,
  dispatch: () => Promise<AnalysisResult>) {
  const bytes = Buffer.byteLength(JSON.stringify(request));
  const estimate = estimateCallEur(bytes, request.maxOutputTokens, rate, usdToEur);
  const id = await reserveCall(db, call, estimate, cap);
  if (!id) throw new BudgetLimitError("Budget cap reached. Remaining funds cannot cover the next call.");

  // Unknown paid usage (including a timeout or crash) leaves the full reservation in place.
  try {
    const answer = await dispatch();
    if (![answer.inputTokens, answer.outputTokens].every(n => Number.isSafeInteger(n) && n >= 0)) {
      throw new Error("Provider returned incomplete token usage.");
    }
    const equivalent = costUsd(answer.inputTokens, answer.outputTokens, rate) * usdToEur;
    await db.aiCall.update({ where: { id, status: "RESERVED" }, data: {
      status: "SETTLED", settledAt: new Date(), paidEquivalentEur: equivalent,
      costEur: paysMoney ? equivalent : 0, inputTokens: answer.inputTokens,
      outputTokens: answer.outputTokens, durationMs: answer.durationMs,
    } });
    return answer;
  } catch (error) {
    const rejected = error instanceof ProviderError && error.status !== undefined
      && [400, 401, 403, 404, 429].includes(error.status);
    const uncertain = paysMoney && !rejected;
    await db.aiCall.updateMany({ where: { id, status: "RESERVED" }, data: {
      status: uncertain ? "FAILED_UNKNOWN_CHARGE" : "FAILED_NO_CHARGE",
      settledAt: new Date(),
    } });
    if (uncertain) throw new Error("Provider charge is unknown. Its budget reservation was retained.", { cause: error });
    throw error;
  }
}
