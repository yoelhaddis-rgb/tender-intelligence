"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db/client";
import { saveLabel } from "./labels";
import { labelInputSchema, type SaveLabelResult } from "./schema";

/**
 * Save one human evaluation label. Returns the assistant suggestion only AFTER the label is saved,
 * so the first label is blind (see src/lib/evaluation/labels.ts).
 */
export async function saveEvalLabel(input: unknown): Promise<SaveLabelResult> {
  const parsed = labelInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "The label was not saved." };
  }
  try {
    const result = await saveLabel(db, parsed.data);
    // Only the report page is refreshed. The labelling page keeps its own state, so the card does not move.
    if (result.ok) revalidatePath("/evaluation");
    return result;
  } catch {
    return { ok: false, message: "Something went wrong while saving. Please try again." };
  }
}
