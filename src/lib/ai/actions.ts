"use server";

import { z } from "zod";
import { analyzeTender, type AnalyzeOutcome } from "./analyze";

const AnalyzeInput = z.object({
  tenderId: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
  force: z.boolean().optional(),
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
    const { recordings, ...outcome } = await analyzeTender(parsed.data.tenderId, { force: parsed.data.force });
    return { ok: true, outcome };
  } catch (e) {
    return { ok: false, error: (e as Error).message.slice(0, 300) };
  }
}
