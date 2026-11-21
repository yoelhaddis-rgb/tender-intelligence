import type { PrismaClient } from "@/generated/prisma/client";
import { reviewStatusFor, type LabelInput, type SaveLabelResult } from "./schema";
import type { SuggestionEvidence } from "./suggest";

function parseEvidence(text: string): SuggestionEvidence[] {
  try {
    return JSON.parse(text) as SuggestionEvidence[];
  } catch {
    return [];
  }
}

/**
 * Save one human label (core of the server action, testable with any database).
 * - The first saved label is kept in firstLabel (it was given BLIND, before the suggestion was shown).
 * - reviewStatus is relative to that first label (CONFIRMED = same, CHANGED = the person changed it).
 * - labeledContentHash binds the label to the notice text it was given on.
 * Only the human fields change; the assistant suggestion and all AI output stay as they are.
 */
export async function saveLabel(db: PrismaClient, input: LabelInput, now: Date = new Date()): Promise<SaveLabelResult> {
  const { tenderId, datasetVersion, label, labeler, note } = input;
  const row = await db.evalLabel.findUnique({
    where: { tenderId_datasetVersion: { tenderId, datasetVersion } },
    include: { tender: { select: { contentHash: true } } },
  });
  if (!row) return { ok: false, message: "This notice is not in the evaluation dataset. The label was not saved." };
  const firstLabel = row.firstLabel ?? label;
  const reviewStatus = reviewStatusFor(label, firstLabel);
  await db.evalLabel.update({
    where: { id: row.id },
    data: {
      label, labeler, note, labeledAt: now, reviewStatus, firstLabel,
      firstLabeledAt: row.firstLabeledAt ?? now,
      labeledContentHash: row.tender.contentHash,
    },
  });
  return {
    ok: true,
    saved: {
      tenderId, label, firstLabel, labeler, note, reviewStatus, labeledAt: now.toISOString(), textChanged: false,
      suggestion: { suggestedLabel: row.suggestedLabel, rationale: row.rationale, evidence: parseEvidence(row.evidence) },
    },
  };
}
