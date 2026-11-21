import {
  LIVE_TIMEOUT_MS,
  Pacer,
  ProviderError,
  redactSecrets,
  withRetries,
  type AnalysisInput,
  type AnalysisProvider,
  type AnalysisResult,
} from "./types";

type ResponsesApiBody = {
  output?: { type?: string; content?: { type?: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string } | null;
};

/**
 * Thin OpenAI adapter (Responses API, json_schema output) behind the same interface.
 * Disabled unless OPENAI_API_KEY is set. Not tested live in this prototype.
 */
export class OpenAIProvider implements AnalysisProvider {
  readonly id = "openai";
  readonly isRecorded = false;
  private readonly pacer: Pacer;

  constructor(
    readonly model: string,
    private readonly apiKey: string,
    minDelayMs: number,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!apiKey) throw new ProviderError("OPENAI_API_KEY is not set, so the OpenAI provider is disabled.");
    this.pacer = new Pacer(minDelayMs);
  }

  async analyze(input: AnalysisInput): Promise<AnalysisResult> {
    return withRetries(async () => {
      await this.pacer.waitTurn();
      const started = Date.now();
      let res: Response;
      try {
        res = await this.fetchImpl("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
          signal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
          body: JSON.stringify({
            model: this.model,
            instructions: input.system,
            input: input.messages.map((m) => ({ role: m.role, content: m.text })),
            max_output_tokens: input.maxOutputTokens,
            store: false,
            text: {
              format: { type: "json_schema", name: "tender_analysis", schema: input.jsonSchema, strict: false },
            },
          }),
        });
      } catch (e) {
        throw new ProviderError(redactSecrets(`OpenAI call failed: ${(e as Error).message}`, [this.apiKey]));
      }
      const body = (await res.json().catch(() => ({}))) as ResponsesApiBody;
      if (!res.ok) {
        throw new ProviderError(
          redactSecrets(`OpenAI call failed (HTTP ${res.status}): ${body.error?.message ?? res.statusText}`, [this.apiKey]),
          res.status,
        );
      }
      const rawText = (body.output ?? [])
        .flatMap((o) => o.content ?? [])
        .filter((c) => c.type === "output_text")
        .map((c) => c.text ?? "")
        .join("");
      return {
        rawText,
        inputTokens: body.usage?.input_tokens ?? 0,
        outputTokens: body.usage?.output_tokens ?? 0,
        durationMs: Date.now() - started,
      };
    });
  }
}
