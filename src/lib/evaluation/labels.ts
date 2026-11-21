import { englishFor, pinnedEnglish, englishDigest } from "@/lib/translation/english";
import type { PrismaClient } from "@/generated/prisma/client";
import { loadDefinition } from "./definition";
import { evalTestMode, isTestDataset, versionNumber } from "./run-types";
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
export async function saveLabel(db: PrismaClient, input: LabelInput, now: Date = new Date(), datasetDir?: string): Promise<SaveLabelResult> {
  const { tenderId, datasetVersion, label, labeler, note } = input;
  if (isTestDataset(datasetVersion) ? !evalTestMode() : versionNumber(datasetVersion) === null) {
    return { ok: false, message: "Unknown or unavailable dataset version." };
  }
  const row = await db.evalLabel.findUnique({
    where: { tenderId_datasetVersion: { tenderId, datasetVersion } },
    include: { tender: { include: { translations: true } } },
  });
  if (!row) return { ok: false, message: "This notice is not in the evaluation dataset. The label was not saved." };
  const first = row.firstLabel === null && row.label === null && row.firstLabelProvenance === null;
  const firstLabel = first ? label : row.firstLabel;
  if (row.tender.contentHash !== input.contentHash) {
    return { ok: false, message: "This notice changed. Please read it again after reloading." };
  }
  if (!first && row.firstLabelProvenance !== "BLIND") {
    return { ok: false, message: "This legacy label has no verified blind decision. Use a new dataset version." };
  }
  if (!first && row.firstContentHash !== input.contentHash) {
    return { ok: false, message: "This fixed dataset uses an earlier notice. Restore the archived text or use a new dataset version." };
  }
  const member = loadDefinition(datasetVersion, datasetDir)?.items.find(item => item.publicationNumber === row.tender.sourceId);
  if (member?.contentHash !== input.contentHash || member.split !== row.split) {
    return { ok: false, message: "The notice differs from the fixed dataset. Restore the archive or select a new dataset version." };
  }
  const english = first ? englishFor(row.tender) : pinnedEnglish(row.firstEnglish);
  if ((input.englishDigest ?? null) !== englishDigest(english)) {
    return { ok: false, message: "The English wording changed. Reload and read the notice again." };
  }
  const reviewStatus = reviewStatusFor(label, firstLabel);
  const updated = await db.evalLabel.updateMany({
    where: { id: row.id, revision: input.revision, firstLabel: row.firstLabel, tender: { contentHash: input.contentHash } },
    data: {
      label, labeler, note, labeledAt: now, reviewStatus,
      ...(first ? { firstEnglish: english ? JSON.stringify(english) : null, firstReadOriginal: !english || !!input.readOriginal, firstLabel, firstLabeledAt: now, firstContentHash: input.contentHash, firstLabelProvenance: "BLIND" }
        : {}),
      revision: { increment: 1 },
      labelChanges: { increment: row.firstLabelProvenance === "BLIND" && row.label !== label ? 1 : 0 },
      labeledContentHash: row.tender.contentHash,
    },
  });
  if (!updated.count) return { ok: false, message: "This notice or its label changed. Reload and read it again before saving." };
  return {
    ok: true,
    saved: {
      revision: input.revision + 1, tenderId, label, firstLabel, labeler, note, reviewStatus, labeledAt: now.toISOString(), textChanged: false,
      suggestion: { suggestedLabel: row.suggestedLabel, rationale: row.rationale, evidence: parseEvidence(row.evidence) },
    },
  };
}
