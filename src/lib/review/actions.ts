"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db/client";
import { READ_ONLY_MESSAGE, readOnlyDemo } from "@/lib/demo";
import type { DecisionFormState } from "./constants";
import { decisionSchema } from "./schema";

/**
 * Save one human decision. This only ever writes to ReviewDecision.
 * Analysis rows (the AI output) are never changed here.
 */
export async function saveDecision(_previous: DecisionFormState, formData: FormData): Promise<DecisionFormState> {
  if (readOnlyDemo()) return { status: "error", message: READ_ONLY_MESSAGE };
  const parsed = decisionSchema.safeParse({
    tenderId: formData.get("tenderId"),
    decision: formData.get("decision"),
    note: formData.get("note") ?? "",
  });

  if (!parsed.success) {
    const fieldErrors: NonNullable<DecisionFormState["fieldErrors"]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === "decision" || key === "note") && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { status: "error", message: "Your decision was not saved. Please fix the points below.", fieldErrors };
  }

  const { tenderId, decision, note } = parsed.data;

  try {
    const tender = await db.tender.findUnique({ where: { id: tenderId }, select: { id: true } });
    if (!tender) {
      return { status: "error", message: "This tender no longer exists. Your decision was not saved." };
    }
    await db.reviewDecision.create({ data: { tenderId, decision, note } });
  } catch {
    return { status: "error", message: "Something went wrong while saving. Please try again." };
  }

  revalidatePath("/");
  revalidatePath(`/tenders/${tenderId}`);
  return { status: "success", message: "Your decision is saved." };
}
