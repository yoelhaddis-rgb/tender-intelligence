import { z } from "zod";
import { HUMAN_LABELS, TEXT_CHANGED } from "./metrics";
import type { SuggestionEvidence } from "./suggest";

/** Shared limits and rules for the labelling form (safe to import in client components). */
export const LABEL_NOTE_MAX = 1000;
export const LABELER_MAX = 60;

/** Input rules for saving one human evaluation label. */
export const labelInputSchema = z.object({
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  englishDigest: z.string().regex(/^[0-9a-f]{64}$/).nullable().optional(),
  readOriginal: z.boolean().optional(),
  revision: z.number().int().nonnegative(),
  tenderId: z.string().trim().min(1, { error: "The notice is missing." }).max(100),
  datasetVersion: z.string().trim().min(1, { error: "The dataset version is missing." }).max(40),
  label: z.enum(HUMAN_LABELS, { error: "Choose Worth reviewing, Not relevant or Unsure." }),
  labeler: z
    .string()
    .trim()
    .min(1, { error: "Enter your name, so others can see who labelled." })
    .max(LABELER_MAX, { error: `The name can have at most ${LABELER_MAX} characters.` }),
  note: z
    .string()
    .trim()
    .max(LABEL_NOTE_MAX, { error: `The note can have at most ${LABEL_NOTE_MAX} characters.` })
    .default(""),
});

export type LabelInput = z.infer<typeof labelInputSchema>;

/**
 * The first label is blind (the assistant suggestion is hidden until it is saved), so review status is
 * relative to the person's OWN first label: CONFIRMED when the label equals it, CHANGED when they changed it.
 */
export function reviewStatusFor(label: string, firstLabel: string | null): "CONFIRMED" | "CHANGED" {
  return firstLabel === null || label === firstLabel ? "CONFIRMED" : "CHANGED";
}

/** Only the original blind decision on this exact text can contribute to a run. */
export function scoringLabel(row: { firstLabel: string | null; firstLabelProvenance: string | null; firstContentHash: string | null }, hash: string) {
  return row.firstLabelProvenance === "BLIND" && row.firstContentHash === hash ? row.firstLabel : null;
}

/** A saved label whose notice text changed afterwards (or that has no text hash) must be checked again. */
export function isTextChanged(row: { label: string | null; labeledContentHash: string | null }, contentHash: string): boolean {
  return row.label !== null && row.labeledContentHash !== contentHash;
}

/** reviewStatus, or TEXT_CHANGED when the label no longer belongs to the current notice text. */
export function effectiveReviewStatus(
  row: { label: string | null; reviewStatus: string; labeledContentHash: string | null },
  contentHash: string,
): string {
  return isTextChanged(row, contentHash) ? TEXT_CHANGED : row.reviewStatus;
}

/** The assistant suggestion. Sent to the browser only AFTER the person saved a first label. */
export type RevealedSuggestion = {
  suggestedLabel: string | null;
  rationale: string;
  evidence: SuggestionEvidence[];
};

export type SavedLabel = {
  tenderId: string;
  label: string;
  firstLabel: string | null;
  revision: number;
  labeler: string;
  note: string;
  reviewStatus: string;
  labeledAt: string;
  textChanged: false;
  suggestion: RevealedSuggestion;
};

export type SaveLabelResult = { ok: true; saved: SavedLabel } | { ok: false; message: string };
