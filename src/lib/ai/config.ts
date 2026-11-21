import { z } from "zod";

export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
export const DEFAULT_OPENAI_MODEL = "gpt-6-luna";

/**
 * USD to EUR conversion factor. ASSUMPTION, not a market rate: 1.0 is a round, cautious value.
 * Change it with AI_USD_TO_EUR. Every EUR amount in this pipeline depends on it.
 */
export const DEFAULT_USD_TO_EUR = 1.0;

/**
 * Minimum pause between two live calls. ASSUMPTION: Google does not publish free-tier limits on the
 * rate-limits page (they are shown per project in AI Studio), so we stay at or below about 15 calls per minute.
 */
export const DEFAULT_MIN_DELAY_MS = 4000;

const EnvSchema = z.object({
  APP_MODE: z.enum(["live", "recorded"]).default("recorded"),
  AI_PROVIDER: z.enum(["gemini", "openai"]).default("gemini"),
  AI_MODEL: z.string().trim().optional(),
  /** "free" or "paid": the billing tier of the API key. Decides whether costEur is 0 or the real price. */
  AI_BILLING_TIER: z.enum(["free", "paid"]).default("free"),
  AI_BUDGET_CAP_EUR: z.coerce.number().nonnegative().default(10),
  AI_MAX_PER_RUN: z.coerce.number().int().positive().default(25),
  AI_USD_TO_EUR: z.coerce.number().positive().default(DEFAULT_USD_TO_EUR),
  AI_MIN_DELAY_MS: z.coerce.number().int().nonnegative().default(DEFAULT_MIN_DELAY_MS),
  AI_RECORDINGS_FILE: z.string().default("src/lib/ai/recordings/recordings.json"),
});

export type AiConfig = {
  mode: "live" | "recorded";
  provider: "gemini" | "openai";
  model: string;
  billingTier: "free" | "paid";
  budgetCapEur: number;
  maxPerRun: number;
  usdToEur: number;
  minDelayMs: number;
  recordingsFile: string;
};

/** Read the AI settings from environment variables. Empty strings count as "not set". */
export function getAiConfig(env: Record<string, string | undefined> = process.env): AiConfig {
  const cleaned = Object.fromEntries(
    Object.entries(env).filter(([, v]) => v !== undefined && v !== ""),
  );
  const e = EnvSchema.parse(cleaned);
  const model = e.AI_MODEL || (e.AI_PROVIDER === "openai" ? DEFAULT_OPENAI_MODEL : DEFAULT_GEMINI_MODEL);
  return {
    mode: e.APP_MODE,
    provider: e.AI_PROVIDER,
    model,
    // OpenAI has no free API tier; every call is paid.
    billingTier: e.AI_PROVIDER === "openai" ? "paid" : e.AI_BILLING_TIER,
    budgetCapEur: e.AI_BUDGET_CAP_EUR,
    maxPerRun: e.AI_MAX_PER_RUN,
    usdToEur: e.AI_USD_TO_EUR,
    minDelayMs: e.AI_MIN_DELAY_MS,
    recordingsFile: e.AI_RECORDINGS_FILE,
  };
}
