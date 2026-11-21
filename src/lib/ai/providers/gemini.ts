import { ApiError, GoogleGenAI } from "@google/genai";
import {
  LIVE_TIMEOUT_MS,
  Pacer,
  ProviderError,
  redactSecrets,
  type AnalysisInput,
  type AnalysisProvider,
  type AnalysisResult,
} from "./types";

/** Google Gemini via the official @google/genai SDK, with JSON Schema structured output. */
export class GeminiProvider implements AnalysisProvider {
  readonly id = "gemini";
  readonly isRecorded = false;
  private readonly client: GoogleGenAI;
  private readonly pacer: Pacer;

  constructor(
    readonly model: string,
    private readonly apiKey: string,
    minDelayMs: number,
  ) {
    if (!apiKey) throw new ProviderError("GEMINI_API_KEY is not set.");
    // SDK retries are switched off (attempts: 1); our own bounded retry rule applies instead.
    this.client = new GoogleGenAI({
      apiKey,
      httpOptions: { timeout: LIVE_TIMEOUT_MS, retryOptions: { attempts: 1 } },
    });
    this.pacer = new Pacer(minDelayMs);
  }

  async analyze(input: AnalysisInput): Promise<AnalysisResult> {
    await this.pacer.waitTurn();
    const started = Date.now();
    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: input.messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.text }],
        })),
        config: {
          systemInstruction: input.system,
          responseMimeType: "application/json",
          responseJsonSchema: input.jsonSchema,
          maxOutputTokens: input.maxOutputTokens,
          temperature: 0,
          // No tools: the model cannot browse, call functions or run code.
          abortSignal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
        },
      });
      const usage = response.usageMetadata;
      const rawText = response.text ?? "";
      return {
        rawText,
        inputTokens: usage?.promptTokenCount ?? NaN,
        // Thinking tokens are billed as output tokens, so they are counted here.
        outputTokens: usage?.totalTokenCount != null && usage.promptTokenCount != null
          ? usage.totalTokenCount - usage.promptTokenCount
          : (usage?.candidatesTokenCount ?? NaN) + (usage?.thoughtsTokenCount ?? 0),
        durationMs: Date.now() - started,
      };
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      const status = e instanceof ApiError ? e.status : undefined;
      const name = (e as Error)?.name;
      const message =
        name === "AbortError" || name === "TimeoutError"
          ? `Gemini call timed out after ${LIVE_TIMEOUT_MS / 1000} s`
          : `Gemini call failed${status ? ` (HTTP ${status})` : ""}: ${(e as Error)?.message ?? String(e)}`;
      throw new ProviderError(redactSecrets(message, [this.apiKey]).slice(0, 1000), status);
    }
  }
}
