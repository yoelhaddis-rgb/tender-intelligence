import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { CATALOG, CATALOG_VERSION } from "@/lib/catalog";
import type { Capability } from "@/lib/catalog/schema";
import { getAiConfig, type AiConfig } from "./config";
import { costUsd, costEur, estimateCallEur, reserveCall, roundEur } from "./cost";
import { verifyEvidence } from "./evidence";
import { buildPrompt, buildRepairMessage, PROMPT_VERSION } from "./prompt";
import {
  createProvider,
  withRetries,
  ProviderError,
  recordingKey,
  redactSecrets,
  type AnalysisProvider,
  type ChatMessage,
  type Recording,
} from "./providers";
import { getRate, rateSourceLabel } from "./rates";
import { parseAnalysisOutput, PROVIDER_JSON_SCHEMA, type AnalysisOutput } from "./schema";

class BudgetLimitError extends Error {}

export const METHOD_LLM = "LLM";
/** Output limit per call. Also used as the worst case in the budget estimate. */
export const MAX_OUTPUT_TOKENS = 4096;
/** One normal call plus at most one repair call after invalid output. */
const MAX_ATTEMPTS = 2;
const MAX_PROVIDER_REQUESTS = 3;

export type AnalysisStatus = "OK" | "INVALID_OUTPUT" | "ERROR" | "SKIPPED_BUDGET";

export type AnalyzeOutcome = {
  tenderId: string;
  title: string;
  /** SKIPPED_EXISTING: a finished analysis already exists for the same text, model and prompt. */
  status: AnalysisStatus | "SKIPPED_EXISTING";
  analysisId?: string;
  priority?: string | null;
  opportunityType?: string | null;
  suggestedBrand?: string | null;
  verifiedQuotes?: number;
  totalQuotes?: number;
  evidenceWarning?: string;
  inputTokens?: number;
  outputTokens?: number;
  costEur?: number;
  paidEquivalentEur?: number;
  errorMessage?: string;
  /** New live answers, so the CLI can save them for recorded mode. */
  recordings?: Recording[];
};

export type AnalyzeOptions = {
  force?: boolean;
  db?: PrismaClient;
  config?: AiConfig;
  provider?: AnalysisProvider;
  catalog?: readonly Capability[];
};

async function getDb(db?: PrismaClient): Promise<PrismaClient> {
  if (db) return db;
  return (await import("@/lib/db/client")).db;
}

/** A finished result is reused; failed or skipped rows are tried again. */
const FINAL_STATUSES = new Set(["OK", "INVALID_OUTPUT"]);

function parseCpv(json: string): string[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.slice(0, 33).filter((code): code is string => typeof code === "string") : [];
  } catch {
    return [];
  }
}

// Serialize analysis writes for the same tender in this process. SQLite protects the shared budget
// across all tenders and processes, including separate CLI invocations.
const tenderQueues = new Map<string, Promise<void>>();

/**
 * Analyse one tender with the configured LLM and store the result as an Analysis row.
 * Idempotent: if an OK / INVALID_OUTPUT row exists for the same tender, method, model, prompt version
 * and text hash, nothing is called unless `force` is true (then that row is overwritten).
 */
export async function analyzeTender(tenderId: string, opts: AnalyzeOptions = {}): Promise<AnalyzeOutcome> {
  const previous = tenderQueues.get(tenderId);
  const turn = Promise.withResolvers<void>();
  tenderQueues.set(tenderId, turn.promise);
  try {
    await previous;
    return await runTenderAnalysis(tenderId, opts);
  } finally {
    turn.resolve();
    if (tenderQueues.get(tenderId) === turn.promise) tenderQueues.delete(tenderId);
  }
}

async function runTenderAnalysis(tenderId: string, opts: AnalyzeOptions): Promise<AnalyzeOutcome> {
  const db = await getDb(opts.db);
  const config = opts.config ?? getAiConfig();
  const catalog = opts.catalog ?? CATALOG;

  const tender = await db.tender.findUnique({ where: { id: tenderId } });
  if (!tender) throw new Error(`Tender not found: ${tenderId}`);

  const provider = opts.provider ?? createProvider(config);
  if (config.mode === "recorded" && !provider.isRecorded) throw new Error("Recorded mode requires a replay provider.");
  const model = provider.model;
  const sourceHash = tender.contentHash;
  const uniqueKey = {
    tenderId_method_model_promptVersion_sourceHash: {
      tenderId,
      method: METHOD_LLM,
      model,
      promptVersion: PROMPT_VERSION,
      sourceHash,
    },
  };

  const existing = await db.analysis.findUnique({ where: uniqueKey });
  if (existing && !opts.force && (FINAL_STATUSES.has(existing.status) || (provider.isRecorded && !existing.isRecorded))) {
    return {
      tenderId,
      title: tender.title,
      status: "SKIPPED_EXISTING",
      analysisId: existing.id,
      priority: existing.priority,
      opportunityType: existing.opportunityType,
      suggestedBrand: existing.suggestedBrand,
      inputTokens: existing.inputTokens ?? undefined,
      outputTokens: existing.outputTokens ?? undefined,
      costEur: existing.costEur ?? undefined,
    };
  }

  const prompt = buildPrompt(
    {
      title: tender.title,
      text: tender.analysisText.trim() ? tender.analysisText : tender.description,
      buyerName: tender.buyerName,
      buyerCountry: tender.buyerCountry,
      cpvCodes: parseCpv(tender.cpvCodes),
      language: tender.language,
    },
    catalog,
  );

  const rate = getRate(model);
  const usdToEur = config.usdToEur;
  const isRecorded = provider.isRecorded;
  // Actual spend is 0 on the free tier and for replayed answers.
  const paysMoney = !isRecorded && config.billingTier === "paid";

  const baseMeta = {
    promptVersion: PROMPT_VERSION,
    catalogVersion: CATALOG_VERSION,
    truncated: prompt.truncated,
    omittedMetadata: prompt.omittedMetadata,
    originalChars: prompt.originalChars,
    sentChars: prompt.sentChars,
    billingTier: isRecorded ? "recorded" : config.billingTier,
    usdToEur,
    usdToEurNote: "Assumed conversion factor (AI_USD_TO_EUR), not a market rate.",
    rate: rate
      ? { inputPerMTokUsd: rate.inputPerMTokUsd, outputPerMTokUsd: rate.outputPerMTokUsd, source: rate.source, verifiedAt: rate.verifiedAt }
      : null,
  };

  const save = async (data: {
    status: AnalysisStatus;
    output: Record<string, unknown>;
    priority?: string | null;
    opportunityType?: string | null;
    suggestedBrand?: string | null;
    inputTokens?: number | null;
    outputTokens?: number | null;
    costEur?: number | null;
    durationMs?: number | null;
    errorMessage?: string | null;
  }) => {
    const row = {
      provider: provider.id,
      catalogVersion: CATALOG_VERSION,
      status: data.status,
      priority: data.priority ?? null,
      opportunityType: data.opportunityType ?? null,
      suggestedBrand: data.suggestedBrand ?? null,
      output: JSON.stringify(data.output),
      inputTokens: data.inputTokens ?? null,
      outputTokens: data.outputTokens ?? null,
      costEur: data.costEur ?? null,
      rateSource: rate ? rateSourceLabel(rate) : null,
      durationMs: data.durationMs ?? null,
      errorMessage: data.errorMessage ?? null,
      isRecorded,
      createdAt: new Date(),
    };
    return db.analysis.upsert({
      where: uniqueKey,
      create: { tenderId, method: METHOD_LLM, model, promptVersion: PROMPT_VERSION, sourceHash, ...row },
      update: row,
    });
  };

  // Without a verified price we cannot keep the budget promise, so a live call is refused.
  if (!rate && !isRecorded) {
    const msg = `No verified price for model "${model}" in src/lib/ai/rates.ts; live call refused.`;
    const saved = await save({ status: "ERROR", output: { meta: baseMeta }, errorMessage: msg });
    return { tenderId, title: tender.title, status: "ERROR", analysisId: saved.id, errorMessage: msg };
  }

  const messages: ChatMessage[] = [{ role: "user", text: prompt.user }];
  const recordings: Recording[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let durationMs = 0;
  let lastRaw = "";
  let lastError = "";
  let parsed: AnalysisOutput | undefined;
  let dispatches = 0;
  const validationErrors: string[] = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS && dispatches < MAX_PROVIDER_REQUESTS && !parsed; attempt++) {
    const key = recordingKey({ sourceHash, promptVersion: PROMPT_VERSION, model, attempt });
    const request = {
      system: prompt.system,
      messages,
      jsonSchema: PROVIDER_JSON_SCHEMA,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      recordingKey: key,
    };
    try {
      const result = await withRetries(async () => {
        if (isRecorded || !rate) return provider.analyze(request);
        const bytes = Buffer.byteLength(JSON.stringify(request));
        const estimate = estimateCallEur(bytes, MAX_OUTPUT_TOKENS, rate, usdToEur);
        const call = { tenderId, analysisKey: key, provider: provider.id, model, attempt: dispatches + 1 };
        const id = await reserveCall(db, call, estimate, config.budgetCapEur);
        if (!id) throw new BudgetLimitError("Budget cap reached. Remaining funds cannot cover the next call.");

        // Unknown paid usage (including a timeout or crash) leaves the full reservation in place.
        dispatches++;
        try {
          const answer = await provider.analyze(request);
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
      }, { retries: MAX_PROVIDER_REQUESTS - dispatches - 1 });
      inputTokens += result.inputTokens;
      outputTokens += result.outputTokens;
      durationMs += result.durationMs;
      lastRaw = result.rawText;
      if (!isRecorded) {
        recordings.push({
          key,
          provider: provider.id,
          model,
          promptVersion: PROMPT_VERSION,
          rawText: result.rawText,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          durationMs: result.durationMs,
          recordedAt: new Date().toISOString(),
        });
      }
    } catch (e) {
      const msg = redactSecrets((e as Error).message ?? String(e)).slice(0, 1000);
      const spent = rate && paysMoney ? costEur(inputTokens, outputTokens, rate, usdToEur) : 0;
      const status = e instanceof BudgetLimitError ? "SKIPPED_BUDGET" : "ERROR";
      const saved = await save({
        status,
        output: { meta: { ...baseMeta, attempts: attempt, dispatches, validationErrors } },
        inputTokens: inputTokens || null,
        outputTokens: outputTokens || null,
        costEur: spent,
        durationMs,
        errorMessage: msg,
      });
      return { tenderId, title: tender.title, status, analysisId: saved.id, errorMessage: msg, recordings };
    }

    const check = parseAnalysisOutput(lastRaw);
    if (check.ok) {
      parsed = check.data;
    } else {
      lastError = check.error;
      validationErrors.push(check.error);
      messages.push({ role: "assistant", text: lastRaw }, { role: "user", text: buildRepairMessage(check.error) });
    }
  }

  const actualEur = rate && paysMoney ? costEur(inputTokens, outputTokens, rate, usdToEur) : 0;
  const paidEquivalentEur = rate ? costEur(inputTokens, outputTokens, rate, usdToEur) : null;
  const attempts = validationErrors.length + (parsed ? 1 : 0);
  const meta = { ...baseMeta, attempts, dispatches, validationErrors, actualCostEur: actualEur, paidEquivalentEur };

  if (!parsed) {
    const saved = await save({
      status: "INVALID_OUTPUT",
      output: { rawText: lastRaw.slice(0, 20_000), meta },
      inputTokens,
      outputTokens,
      costEur: actualEur,
      durationMs,
      errorMessage: lastError.slice(0, 1000),
    });
    return {
      tenderId,
      title: tender.title,
      status: "INVALID_OUTPUT",
      analysisId: saved.id,
      inputTokens,
      outputTokens,
      costEur: actualEur,
      paidEquivalentEur: paidEquivalentEur ?? undefined,
      errorMessage: lastError,
      recordings,
    };
  }

  const evidence = verifyEvidence(parsed, prompt.sentText);
  const knownIds = new Set(catalog.map((c) => c.id));
  const output = {
    ...parsed,
    matches: evidence.matches.map((m) => ({ ...m, capabilityKnown: knownIds.has(m.capabilityId) })),
    evidence: { verifiedCount: evidence.verifiedCount, totalQuotes: evidence.matches.length },
    ...(evidence.evidenceWarning ? { evidenceWarning: evidence.evidenceWarning } : {}),
    meta,
  };

  const saved = await save({
    status: "OK",
    output,
    priority: parsed.priority,
    opportunityType: parsed.opportunityType,
    suggestedBrand: parsed.suggestedBrand,
    inputTokens,
    outputTokens,
    costEur: actualEur,
    durationMs,
  });

  return {
    tenderId,
    title: tender.title,
    status: "OK",
    analysisId: saved.id,
    priority: parsed.priority,
    opportunityType: parsed.opportunityType,
    suggestedBrand: parsed.suggestedBrand,
    verifiedQuotes: evidence.verifiedCount,
    totalQuotes: evidence.matches.length,
    evidenceWarning: evidence.evidenceWarning,
    inputTokens,
    outputTokens,
    costEur: roundEur(actualEur),
    paidEquivalentEur: paidEquivalentEur ?? undefined,
    recordings,
  };
}

/**
 * Analyse several tenders one after another (never in parallel, to respect rate limits).
 * At most `limit` tenders, and never more than AI_MAX_PER_RUN. Stops early when the budget is reached.
 */
export async function analyzeBatch(ids: string[], limit: number, opts: AnalyzeOptions = {}): Promise<AnalyzeOutcome[]> {
  const config = opts.config ?? getAiConfig();
  const db = await getDb(opts.db);
  const provider = opts.provider ?? createProvider(config);
  const max = Math.max(0, Math.min(limit, config.maxPerRun));
  const outcomes: AnalyzeOutcome[] = [];
  for (const id of [...new Set(ids)].slice(0, max)) {
    const outcome = await analyzeTender(id, { ...opts, db, config, provider });
    outcomes.push(outcome);
    if (outcome.status === "SKIPPED_BUDGET") break;
  }
  return outcomes;
}
