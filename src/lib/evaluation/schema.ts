import { z } from "zod";
import { HUMAN_LABELS } from "./metrics";

/** Shared limits for the labelling form (safe to import in client components). */
export const LABEL_NOTE_MAX = 1000;
export const LABELER_MAX = 60;

/** Input rules for saving one human evaluation label. */
export const labelInputSchema = z.object({
  tenderId: z.string().trim().min(1, { error: "The notice is missing." }).max(100),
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

/** CONFIRMED when the person chose the suggested label, CHANGED otherwise. */
export function reviewStatusFor(label: string, suggestedLabel: string | null): "CONFIRMED" | "CHANGED" {
  return label === suggestedLabel ? "CONFIRMED" : "CHANGED";
}

export type SavedLabel = {
  tenderId: string;
  label: string;
  labeler: string;
  note: string;
  reviewStatus: string;
  labeledAt: string;
};

export type SaveLabelResult = { ok: true; saved: SavedLabel } | { ok: false; message: string };
