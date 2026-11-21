export type ChatMessage = { role: "user" | "assistant"; text: string };

export type AnalysisInput = {
  system: string;
  messages: ChatMessage[];
  /** JSON Schema the answer must follow (structured output). */
  jsonSchema: Record<string, unknown>;
  maxOutputTokens: number;
  /** Key used by the recorded provider to find a saved answer (sourceHash + prompt version + attempt). */
  recordingKey: string;
};

export type AnalysisResult = {
  rawText: string;
  /** Parsed JSON when the provider returns it directly (validation happens later, in analyze.ts). */
  parsed?: unknown;
  /** Measured by the provider (usage metadata). Output includes thinking tokens where the provider reports them. */
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
};

export interface AnalysisProvider {
  /** "gemini" | "openai" | "recorded" */
  readonly id: string;
  readonly model: string;
  /** true when no network call is made (replayed answers). */
  readonly isRecorded: boolean;
  analyze(input: AnalysisInput): Promise<AnalysisResult>;
}

/** Error from a provider, with the HTTP status when known (used for the retry rule). */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export const LIVE_TIMEOUT_MS = 60_000;
export const MAX_RETRIES = 2;

/** Retry only on rate limits (429) and server errors (5xx). */
export function isRetryable(status: number | undefined): boolean {
  return status === 429 || (status !== undefined && status >= 500 && status < 600);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run `fn` with at most MAX_RETRIES retries on 429/5xx, waiting 2 s, then 4 s (exponential backoff).
 * Other errors (bad request, auth, timeout) fail at once.
 */
export async function withRetries<T>(
  fn: () => Promise<T>,
  opts: { retries?: number; baseDelayMs?: number; wait?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const retries = opts.retries ?? MAX_RETRIES;
  const base = opts.baseDelayMs ?? 2000;
  const wait = opts.wait ?? sleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const status = e instanceof ProviderError ? e.status : undefined;
      if (attempt >= retries || !isRetryable(status)) throw e;
      await wait(base * 2 ** attempt);
    }
  }
}

/** Keeps a minimum pause between live calls (free-tier friendly). One pacer per process. */
export class Pacer {
  private last = 0;
  constructor(private readonly minDelayMs: number) {}
  async waitTurn(): Promise<void> {
    const due = this.last + this.minDelayMs - Date.now();
    if (due > 0) await sleep(due);
    this.last = Date.now();
  }
}

/** Remove anything that looks like an API key from an error message before it is stored or shown. */
export function redactSecrets(message: string, secrets: (string | undefined)[] = []): string {
  let out = message;
  for (const s of secrets) if (s && s.length > 8) out = out.split(s).join("[redacted]");
  return out.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted]").replace(/sk-[0-9A-Za-z_-]{20,}/g, "[redacted]");
}
