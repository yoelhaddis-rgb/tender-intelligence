/**
 * Token prices per model. Every number here was read on the official pricing page on the date in
 * `verifiedAt` (category: source-based). Prices change; check the source before relying on them.
 */
export type ModelRate = {
  model: string;
  provider: "gemini" | "openai";
  /** USD per 1 million input tokens (text), paid tier, standard (non-batch). */
  inputPerMTokUsd: number;
  /** USD per 1 million output tokens (including thinking tokens for Gemini), paid tier. */
  outputPerMTokUsd: number;
  currency: "USD";
  /** Whether the provider offers a free tier for this model (no charge, but data may be used by the provider). */
  freeTierAvailable: boolean;
  source: string;
  verifiedAt: string;
  note?: string;
};

const GEMINI_PRICING = "https://ai.google.dev/gemini-api/docs/pricing (redirects to https://aistudio.google.com/docs/pricing)";
const OPENAI_PRICING = "https://developers.openai.com/api/docs/pricing";

export const RATES: Record<string, ModelRate> = {
  "gemini-3.1-flash-lite": {
    model: "gemini-3.1-flash-lite",
    provider: "gemini",
    inputPerMTokUsd: 0.25,
    outputPerMTokUsd: 1.5,
    currency: "USD",
    freeTierAvailable: true,
    source: GEMINI_PRICING,
    verifiedAt: "2026-11-21",
    note: "Default model: cheapest Gemini model that this API key could call with structured output (tested 2026-11-21).",
  },
  "gemini-3.5-flash-lite": {
    model: "gemini-3.5-flash-lite",
    provider: "gemini",
    inputPerMTokUsd: 0.3,
    outputPerMTokUsd: 2.5,
    currency: "USD",
    freeTierAvailable: true,
    source: GEMINI_PRICING,
    verifiedAt: "2026-11-21",
  },
  "gemini-3.8-flash": {
    model: "gemini-3.8-flash",
    provider: "gemini",
    inputPerMTokUsd: 0.75,
    outputPerMTokUsd: 3.75,
    currency: "USD",
    freeTierAvailable: true,
    source: GEMINI_PRICING,
    verifiedAt: "2026-11-21",
    note: "Price valid through 2026-12-31; the page says it doubles (USD 1.50 / 7.50) from 2027-01-01.",
  },
  "gpt-6-luna": {
    model: "gpt-6-luna",
    provider: "openai",
    inputPerMTokUsd: 0.1,
    outputPerMTokUsd: 0.5,
    currency: "USD",
    freeTierAvailable: false,
    source: OPENAI_PRICING,
    verifiedAt: "2026-11-21",
    note: "Cheapest current OpenAI text model on the pricing page; model page lists structured_outputs.",
  },
};

/** Embedding model for a later semantic baseline (not used by the LLM pipeline yet). */
export const EMBEDDING_RATE = {
  model: "gemini-embedding-001",
  inputPerMTokUsd: 0.15,
  freeTierAvailable: true,
  alternative: { model: "gemini-embedding-2", inputPerMTokUsd: 0.2, note: "multimodal" },
  source: GEMINI_PRICING,
  verifiedAt: "2026-11-21",
} as const;

export function getRate(model: string): ModelRate | undefined {
  return RATES[model];
}

/** Text for Analysis.rateSource, e.g. "…/pricing (2026-11-21)". */
export function rateSourceLabel(rate: ModelRate): string {
  return `${rate.source} (${rate.verifiedAt})`;
}
