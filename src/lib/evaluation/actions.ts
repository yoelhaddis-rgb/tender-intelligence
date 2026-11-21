"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db/client";
import { labelInputSchema, reviewStatusFor, type SaveLabelResult } from "./schema";

/**
 * Save one human evaluation label. Only EvalLabel.label / labeler / note / labeledAt / reviewStatus change.
 * The assistant suggestion and all AI output stay as they are.
 */
export async function saveEvalLabel(input: unknown): Promise<SaveLabelResult> {
  const parsed = labelInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "The label was not saved." };
  }
  const { tenderId, label, labeler, note } = parsed.data;
  try {
    const row = await db.evalLabel.findUnique({ where: { tenderId }, select: { suggestedLabel: true } });
    if (!row) return { ok: false, message: "This notice is not in the evaluation dataset. The label was not saved." };
    const labeledAt = new Date();
    const reviewStatus = reviewStatusFor(label, row.suggestedLabel);
    await db.evalLabel.update({ where: { tenderId }, data: { label, labeler, note, labeledAt, reviewStatus } });
    revalidatePath("/evaluation");
    revalidatePath("/evaluation/labels");
    return { ok: true, saved: { tenderId, label, labeler, note, reviewStatus, labeledAt: labeledAt.toISOString() } };
  } catch {
    return { ok: false, message: "Something went wrong while saving. Please try again." };
  }
}
