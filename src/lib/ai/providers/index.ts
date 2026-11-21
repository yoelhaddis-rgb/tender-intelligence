import type { AiConfig } from "../config";
import { GeminiProvider } from "./gemini";
import { OpenAIProvider } from "./openai";
import { RecordedProvider, loadRecordings } from "./recorded";
import type { AnalysisProvider } from "./types";

export * from "./types";
export { GeminiProvider } from "./gemini";
export { OpenAIProvider } from "./openai";
export { RecordedProvider, loadRecordings, saveRecordings, recordingKey } from "./recorded";
export type { Recording } from "./recorded";

// One provider per (provider, model) per process, so the pause between calls holds across requests.
const cache = new Map<string, AnalysisProvider>();

/**
 * Pick the provider from the config. APP_MODE=recorded ALWAYS returns the recorded provider,
 * so no network call can happen in that mode.
 */
export function createProvider(config: AiConfig, env: Record<string, string | undefined> = process.env): AnalysisProvider {
  if (config.mode === "recorded") {
    return new RecordedProvider(config.model, loadRecordings(config.recordingsFile));
  }
  const key = `${config.provider}:${config.model}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const provider =
    config.provider === "openai"
      ? new OpenAIProvider(config.model, env.OPENAI_API_KEY ?? "", config.minDelayMs)
      : new GeminiProvider(config.model, env.GEMINI_API_KEY ?? "", config.minDelayMs);
  cache.set(key, provider);
  return provider;
}
