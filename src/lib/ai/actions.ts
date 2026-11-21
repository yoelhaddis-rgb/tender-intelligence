"use server";

import { z } from "zod";
import { analyzeTender, type AnalyzeOutcome } from "./analyze";

const AnalyzeInput = z.strictObject({
  tenderId: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
});

export type AnalyzeActionResult =
  | { ok: true; outcome: Omit<AnalyzeOutcome, "recordings"> }
  | { ok: false; error: string };

/**
 * Server action for the UI: analyse one tender. Runs on the server only, so API keys never reach the browser.
 * In APP_MODE=recorded it only replays saved answers.
 */
export async function analyzeTenderAction(input: unknown): Promise<AnalyzeActionResult> {
  const parsed = AnalyzeInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid tender id." };
  try {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { recordings, ...outcome } = await analyzeTender(parsed.data.tenderId);
    if (outcome.status === "ERROR") return { ok: false, error: "Analysis failed. Check the local provider settings." };
    return { ok: true, outcome };
  } catch {
    return { ok: false, error: "Analysis could not be completed." };
  }
}
