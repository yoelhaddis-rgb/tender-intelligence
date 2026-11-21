import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { LEGACY_PROMPT_VERSION, PROMPT_VERSION } from "../prompt";
import { ProviderError, type AnalysisInput, type AnalysisProvider, type AnalysisResult } from "./types";

/** One saved model answer, replayed in APP_MODE=recorded. */
export const RecordingSchema = z.object({
  key: z.string(),
  provider: z.string(),
  model: z.string(),
  promptVersion: z.string(),
  rawText: z.string(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  recordedAt: z.string(),
});
export type Recording = z.infer<typeof RecordingSchema>;

/** Key of a recording: same tender text, prompt version, model and attempt number. */
export function recordingKey(args: { sourceHash: string; promptVersion: string; model: string; attempt: number }): string {
  return `${args.sourceHash}:${args.promptVersion}:${args.model}:${args.attempt}`;
}

export function loadRecordings(file: string): Recording[] {
  const path = resolve(file);
  if (!existsSync(path)) return [];
  return z.array(RecordingSchema).parse(JSON.parse(readFileSync(path, "utf8")));
}

/** Add or replace recordings (by key) in the JSON file. Only used by the CLI with --save-recordings. */
export function saveRecordings(file: string, add: Recording[]): void {
  const path = resolve(file);
  const byKey = new Map(loadRecordings(path).map((r) => [r.key, r]));
  for (const r of add) byKey.set(r.key, r);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify([...byKey.values()], null, 2)}\n`);
}

/** Replays saved answers. Never makes a network call. */
export class RecordedProvider implements AnalysisProvider {
  readonly id = "recorded";
  readonly isRecorded = true;
  private readonly byKey: Map<string, Recording>;

  constructor(
    readonly model: string,
    recordings: Recording[],
  ) {
    this.byKey = new Map(recordings.map((r) => [r.key, r]));
  }

  async analyze(input: AnalysisInput): Promise<AnalysisResult> {
    // Replay legacy answers only in recorded mode. The pipeline validates their evidence again.
    const legacyKey = input.recordingKey.replace(`:${PROMPT_VERSION}:`, `:${LEGACY_PROMPT_VERSION}:`);
    const rec = this.byKey.get(input.recordingKey) ?? this.byKey.get(legacyKey);
    if (!rec) {
      throw new ProviderError(
        "No recorded answer for this tender, prompt version and model. Switch to APP_MODE=live to analyse it.",
      );
    }
    return {
      rawText: rec.rawText,
      inputTokens: rec.inputTokens,
      outputTokens: rec.outputTokens,
      durationMs: 0,
    };
  }
}
