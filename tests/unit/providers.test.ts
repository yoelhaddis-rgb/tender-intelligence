import { describe, expect, it, vi } from "vitest";
import { getAiConfig } from "@/lib/ai/config";
import {
  createProvider,
  isRetryable,
  OpenAIProvider,
  ProviderError,
  RecordedProvider,
  recordingKey,
  redactSecrets,
  withRetries,
} from "@/lib/ai/providers";

const input = {
  system: "s",
  messages: [{ role: "user" as const, text: "u" }],
  jsonSchema: { type: "object" },
  maxOutputTokens: 100,
  recordingKey: recordingKey({ sourceHash: "abc", promptVersion: "v1", model: "m", attempt: 1 }),
};

describe("retry rule", () => {
  it("retries only 429 and 5xx", () => {
    expect(isRetryable(429)).toBe(true);
    expect(isRetryable(503)).toBe(true);
    expect(isRetryable(400)).toBe(false);
    expect(isRetryable(undefined)).toBe(false);
  });

  it("gives up after 2 retries (3 attempts in total)", async () => {
    const fn = vi.fn().mockRejectedValue(new ProviderError("busy", 429));
    const waits: number[] = [];
    await expect(withRetries(fn, { wait: async (ms) => void waits.push(ms) })).rejects.toThrow("busy");
    expect(fn).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([2000, 4000]);
  });

  it("does not retry a 400", async () => {
    const fn = vi.fn().mockRejectedValue(new ProviderError("bad", 400));
    await expect(withRetries(fn, { wait: async () => {} })).rejects.toThrow("bad");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("returns after a temporary 503", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new ProviderError("down", 503)).mockResolvedValue("ok");
    expect(await withRetries(fn, { wait: async () => {} })).toBe("ok");
  });
});

describe("recorded provider", () => {
  it("replays a saved answer without network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const p = new RecordedProvider("m", [
      { key: input.recordingKey, provider: "gemini", model: "m", promptVersion: "v1", rawText: "{}", inputTokens: 10, outputTokens: 5, durationMs: 100, recordedAt: "2026-11-21" },
    ]);
    const r = await p.analyze(input);
    expect(r).toMatchObject({ rawText: "{}", inputTokens: 10, outputTokens: 5 });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("fails clearly when no answer is saved", async () => {
    await expect(new RecordedProvider("m", []).analyze(input)).rejects.toThrow(/No recorded answer/);
  });

  it("is always used in APP_MODE=recorded, even with keys set", () => {
    const config = getAiConfig({ APP_MODE: "recorded", AI_RECORDINGS_FILE: "does-not-exist.json" });
    const p = createProvider(config, { GEMINI_API_KEY: "x".repeat(39), OPENAI_API_KEY: "y".repeat(40) });
    expect(p.id).toBe("recorded");
    expect(p.isRecorded).toBe(true);
  });
});

describe("OpenAI adapter", () => {
  it("is disabled without a key", () => {
    expect(() => new OpenAIProvider("gpt-6-luna", "", 0)).toThrow(/OPENAI_API_KEY/);
  });

  it("reads output text and usage from a Responses API body", async () => {
    const fakeFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          output: [{ type: "message", content: [{ type: "output_text", text: '{"a":1}' }] }],
          usage: { input_tokens: 12, output_tokens: 7 },
        }),
        { status: 200 },
      ),
    );
    const p = new OpenAIProvider("gpt-6-luna", "sk-test-key-123456789", 0, fakeFetch as unknown as typeof fetch);
    const r = await p.analyze(input);
    expect(r).toMatchObject({ rawText: '{"a":1}', inputTokens: 12, outputTokens: 7 });
    const body = JSON.parse(fakeFetch.mock.calls[0][1].body);
    expect(body.text.format.type).toBe("json_schema");
  });
});

describe("redactSecrets", () => {
  it("removes API keys from messages", () => {
    const key = "AIzaSyD" + "x".repeat(32);
    expect(redactSecrets(`failed with key=${key}`)).not.toContain(key);
    expect(redactSecrets("token mysecretvalue123 used", ["mysecretvalue123"])).toBe("token [redacted] used");
  });
});
