import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ApiError, GoogleGenAI } from "@google/genai";
import type { PrismaClient } from "@/generated/prisma/client";
import type { AiConfig } from "@/lib/ai/config";
import { costUsd, estimateCallEur, reserveCall, roundEur } from "@/lib/ai/cost";
import { LIVE_TIMEOUT_MS, Pacer, ProviderError, redactSecrets, withRetries } from "@/lib/ai/providers/types";
import { EMBEDDING_RATE, type ModelRate } from "@/lib/ai/rates";

/**
 * Gemini text embeddings for the SEMANTIC baseline of the evaluation.
 * Every live request goes through the same AiCall ledger and budget cap as the LLM analysis
 * (analysisKey starts with "SEMANTIC:"). Vectors are cached in a local JSON file keyed by a hash of
 * model + settings + text, so a second run makes no calls. Recorded mode never calls the network.
 */

export const EMBEDDING_MODEL = EMBEDDING_RATE.model;
/** 768 is one of the sizes the docs recommend (768, 1536, 3072); smaller cache, same ranking quality for us. */
export const EMBEDDING_DIMS = 768;
export const EMBEDDING_TASK = "SEMANTIC_SIMILARITY";
/** gemini-embedding-001 accepts up to 2,048 tokens per text; 6,000 characters stays below that for DE/NL/EN text. */
export const MAX_EMBED_CHARS = 6000;
/** Texts per request (batchEmbedContents). */
export const EMBED_BATCH = 50;
export const LEDGER_TENDER_ID = "EVAL_SEMANTIC";
export const DEFAULT_CACHE_FILE = "prisma/eval-cache/embeddings.json";

/** Price of the embedding model, shaped like the LLM rates so the same cost helpers apply. */
export const EMBEDDING_MODEL_RATE: ModelRate = {
  model: EMBEDDING_RATE.model,
  provider: "gemini",
  inputPerMTokUsd: EMBEDDING_RATE.inputPerMTokUsd,
  outputPerMTokUsd: 0,
  currency: "USD",
  freeTierAvailable: EMBEDDING_RATE.freeTierAvailable,
  source: EMBEDDING_RATE.source,
  verifiedAt: EMBEDDING_RATE.verifiedAt,
};

/** The semantic method could not run. The reason is shown in the UI as "Not run: …". */
export class NotRunError extends Error {}

export type EmbedResult = { vectors: number[][]; inputTokens: number | null; durationMs: number };

export interface EmbeddingProvider {
  readonly model: string;
  embed(texts: string[]): Promise<EmbedResult>;
}

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly model = EMBEDDING_MODEL;
  private readonly client: GoogleGenAI;
  private readonly pacer: Pacer;

  constructor(private readonly apiKey: string, minDelayMs: number) {
    if (!apiKey) throw new NotRunError("GEMINI_API_KEY is not set.");
    this.client = new GoogleGenAI({ apiKey, httpOptions: { timeout: LIVE_TIMEOUT_MS, retryOptions: { attempts: 1 } } });
    this.pacer = new Pacer(minDelayMs);
  }

  async embed(texts: string[]): Promise<EmbedResult> {
    await this.pacer.waitTurn();
    const started = Date.now();
    try {
      const response = await this.client.models.embedContent({
        model: this.model,
        contents: texts,
        config: { taskType: EMBEDDING_TASK, outputDimensionality: EMBEDDING_DIMS, abortSignal: AbortSignal.timeout(LIVE_TIMEOUT_MS) },
      });
      const vectors = (response.embeddings ?? []).map((e) => e.values ?? []);
      if (vectors.length !== texts.length || vectors.some((v) => v.length === 0)) {
        throw new ProviderError(`Embedding answer had ${vectors.length} vectors for ${texts.length} texts.`);
      }
      const tokens = response.usageMetadata?.promptTokenCount;
      return { vectors, inputTokens: typeof tokens === "number" ? tokens : null, durationMs: Date.now() - started };
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      const status = e instanceof ApiError ? e.status : undefined;
      const message = `Gemini embedding call failed${status ? ` (HTTP ${status})` : ""}: ${(e as Error)?.message ?? String(e)}`;
      throw new ProviderError(redactSecrets(message, [this.apiKey]).slice(0, 600), status);
    }
  }
}

type CacheEntry = { vector: number[]; durationMs: number; createdAt: string };
type CacheFile = { model: string; dims: number; task: string; entries: Record<string, CacheEntry> };

export function embeddingKey(text: string): string {
  return createHash("sha256").update(`${EMBEDDING_MODEL}|${EMBEDDING_DIMS}|${EMBEDDING_TASK}|${text}`).digest("hex");
}

/** Prepare a text for embedding: collapse whitespace and cut to MAX_EMBED_CHARS. */
export function embeddingText(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_EMBED_CHARS);
}

function readCache(file: string): CacheFile {
  if (!existsSync(file)) return { model: EMBEDDING_MODEL, dims: EMBEDDING_DIMS, task: EMBEDDING_TASK, entries: {} };
  return JSON.parse(readFileSync(file, "utf8")) as CacheFile;
}

function writeCache(file: string, cache: CacheFile) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(cache));
}

function normalize(v: number[]): number[] {
  const len = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => Math.round((x / len) * 1e6) / 1e6);
}

/** Cosine similarity of two vectors. */
export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export type EmbeddingUsage = {
  requests: number;
  cachedTexts: number;
  newTexts: number;
  /** Measured tokens when the API reports them; null when it does not. */
  measuredInputTokens: number | null;
  /** Upper bound for ALL texts used (1 token per UTF-8 byte), also for cached ones. */
  upperBoundInputTokens: number;
  /** Paid-tier price of upperBoundInputTokens (USD price × assumed factor). */
  upperBoundPaidEquivalentEur: number;
  actualEur: number;
  paidEquivalentEur: number;
  callDurationMs: number;
  /** Sum of the saved call time of every vector used (also for cached ones). */
  totalEmbeddingMs: number;
};

/**
 * Embed texts, using the cache first. New texts are sent in batches through the AiCall ledger.
 * Throws NotRunError when the method cannot run (recorded mode with missing vectors, no key, budget, API error).
 */
export async function embedTexts(
  texts: string[],
  opts: { db: PrismaClient; config: AiConfig; provider?: EmbeddingProvider; cacheFile?: string; env?: Record<string, string | undefined> },
): Promise<{ vectors: number[][]; usage: EmbeddingUsage }> {
  const cacheFile = path.resolve(opts.cacheFile ?? DEFAULT_CACHE_FILE);
  const cache = readCache(cacheFile);
  const prepared = texts.map(embeddingText);
  const keys = prepared.map(embeddingKey);
  const missing = [...new Set(keys.filter((k) => !cache.entries[k]))];
  const usage: EmbeddingUsage = {
    requests: 0, cachedTexts: keys.length - missing.length, newTexts: missing.length,
    measuredInputTokens: null, upperBoundInputTokens: 0, upperBoundPaidEquivalentEur: 0, actualEur: 0, paidEquivalentEur: 0, callDurationMs: 0, totalEmbeddingMs: 0,
  };

  if (missing.length > 0) {
    if (opts.config.mode === "recorded" && !opts.provider) {
      throw new NotRunError(`Recorded mode makes no network calls, and ${missing.length} text(s) have no cached embedding. Run with APP_MODE=live once.`);
    }
    const provider = opts.provider ?? new GeminiEmbeddingProvider((opts.env ?? process.env).GEMINI_API_KEY ?? "", opts.config.minDelayMs);
    const paysMoney = opts.config.billingTier === "paid";
    const textByKey = new Map(keys.map((k, i) => [k, prepared[i]]));
    let measured = 0;
    let allMeasured = true;

    for (let start = 0; start < missing.length; start += EMBED_BATCH) {
      const batchKeys = missing.slice(start, start + EMBED_BATCH);
      const batchTexts = batchKeys.map((k) => textByKey.get(k)!);
      const bytes = Buffer.byteLength(JSON.stringify(batchTexts));
      const estimate = estimateCallEur(bytes, 0, EMBEDDING_MODEL_RATE, opts.config.usdToEur);
      const batchHash = createHash("sha256").update(batchKeys.join("|")).digest("hex").slice(0, 16);
      let dispatches = 0;
      const result = await withRetries(async () => {
        const id = await reserveCall(
          opts.db,
          { tenderId: LEDGER_TENDER_ID, analysisKey: `SEMANTIC:${batchHash}`, provider: "gemini", model: EMBEDDING_MODEL, attempt: ++dispatches },
          estimate,
          opts.config.budgetCapEur,
        );
        if (!id) throw new NotRunError("Budget cap reached. Remaining funds cannot cover the embedding call.");
        try {
          const answer = await provider.embed(batchTexts);
          // Tokens are not always reported for embeddings; then 1 token per byte is used as an upper bound.
          const tokens = answer.inputTokens ?? bytes;
          const equivalent = costUsd(tokens, 0, EMBEDDING_MODEL_RATE) * opts.config.usdToEur;
          await opts.db.aiCall.update({ where: { id, status: "RESERVED" }, data: {
            status: "SETTLED", settledAt: new Date(), paidEquivalentEur: equivalent, costEur: paysMoney ? equivalent : 0,
            inputTokens: answer.inputTokens, outputTokens: 0, durationMs: answer.durationMs,
          } });
          return answer;
        } catch (error) {
          const rejected = error instanceof ProviderError && error.status !== undefined && [400, 401, 403, 404, 429].includes(error.status);
          const uncertain = paysMoney && !rejected;
          await opts.db.aiCall.updateMany({ where: { id, status: "RESERVED" }, data: {
            status: uncertain ? "FAILED_UNKNOWN_CHARGE" : "FAILED_NO_CHARGE", settledAt: new Date(),
          } });
          throw error;
        }
      }).catch((e: unknown) => {
        if (e instanceof NotRunError) throw e;
        throw new NotRunError((e as Error).message ?? String(e));
      });

      usage.requests += dispatches;
      usage.callDurationMs += result.durationMs;
      if (result.inputTokens === null) allMeasured = false;
      else measured += result.inputTokens;
      const tokens = result.inputTokens ?? bytes;
      const equivalent = costUsd(tokens, 0, EMBEDDING_MODEL_RATE) * opts.config.usdToEur;
      usage.paidEquivalentEur += equivalent;
      if (paysMoney) usage.actualEur += equivalent;
      const perText = Math.round(result.durationMs / batchKeys.length);
      batchKeys.forEach((k, i) => {
        cache.entries[k] = { vector: normalize(result.vectors[i]), durationMs: perText, createdAt: new Date().toISOString() };
      });
      writeCache(cacheFile, cache);
    }
    usage.measuredInputTokens = allMeasured ? measured : null;
    usage.paidEquivalentEur = roundEur(usage.paidEquivalentEur);
    usage.actualEur = roundEur(usage.actualEur);
  }

  usage.upperBoundInputTokens = prepared.reduce((sum, t) => sum + Buffer.byteLength(t), 0);
  usage.upperBoundPaidEquivalentEur = roundEur(costUsd(usage.upperBoundInputTokens, 0, EMBEDDING_MODEL_RATE) * opts.config.usdToEur);
  usage.totalEmbeddingMs = keys.reduce((s, k) => s + (cache.entries[k]?.durationMs ?? 0), 0);
  return { vectors: keys.map((k) => cache.entries[k].vector), usage };
}
