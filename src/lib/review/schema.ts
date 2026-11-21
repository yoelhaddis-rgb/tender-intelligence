import { z } from "zod";
import { DECISIONS } from "@/lib/tenders/types";
import { NOTE_MAX_LENGTH } from "./constants";

/** Input rules for saving one human review decision. */
export const decisionSchema = z.object({
  tenderId: z.string().trim().min(1, { error: "The tender is missing." }),
  decision: z.enum(DECISIONS, { error: "Choose one of the three options." }),
  note: z
    .string()
    .trim()
    .max(NOTE_MAX_LENGTH, { error: `The note can have at most ${NOTE_MAX_LENGTH} characters.` }),
});

export type DecisionInput = z.infer<typeof decisionSchema>;
