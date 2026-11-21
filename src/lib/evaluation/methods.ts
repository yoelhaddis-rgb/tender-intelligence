import type { Capability } from "@/lib/catalog/schema";
import { keywordMatch } from "@/lib/matching/keyword";
import type { BinaryLabel } from "./metrics";

/**
 * Prediction rules of the compared methods (pure). Each method family can have variants; the first
 * variant of each family is the primary one shown in the headline cards.
 */

export const METHOD_FAMILIES = ["KEYWORD", "SEMANTIC", "LLM"] as const;
export type MethodFamily = (typeof METHOD_FAMILIES)[number];

export type VariantInfo = { family: MethodFamily; variant: string; name: string; rule: string; primary: boolean };

export const VARIANTS: VariantInfo[] = [
  {
    family: "KEYWORD", variant: "capability-terms", primary: true, name: "Keyword search",
    rule: "Worth reviewing when any capability term (catalog synonym or product name) is in the text.",
  },
  {
    family: "KEYWORD", variant: "terms-or-field-words", primary: false, name: "Keyword search (incl. field words)",
    rule: "Also flags notices with only general field words such as wastewater or sewer (the default rule in keyword.ts).",
  },
  {
    family: "SEMANTIC", variant: "max-cosine", primary: true, name: "Semantic search",
    rule: "Similarity between the notice and each catalog entry (Gemini embeddings). Worth reviewing when the best similarity reaches a threshold chosen on the DEV split.",
  },
  {
    family: "LLM", variant: "high-or-medium", primary: true, name: "AI assessment",
    rule: "Worth reviewing when the AI priority is HIGH or MEDIUM. LOW and INSUFFICIENT_INFO count as not relevant.",
  },
  {
    family: "LLM", variant: "high-medium-or-insufficient", primary: false, name: "AI assessment (unclear = read)",
    rule: "Also flags INSUFFICIENT_INFO, so unclear notices are read by a person (safer for missed opportunities).",
  },
];

export function variantInfo(family: string, variant: string): VariantInfo | undefined {
  return VARIANTS.find((v) => v.family === family && v.variant === variant);
}

export function keywordPrediction(text: string, catalog: readonly Capability[], variant: string): { predicted: BinaryLabel; detail: string } {
  const k = keywordMatch(text, catalog);
  if (variant === "terms-or-field-words") {
    return { predicted: k.predicted, detail: k.matchedTerms.length ? `Terms: ${terms(k)}` : k.domainTerms.length ? `Field words: ${k.domainTerms.slice(0, 4).join(", ")}` : "No term matched" };
  }
  return {
    predicted: k.capabilities.length > 0 ? "WORTH_REVIEWING" : "NOT_RELEVANT",
    detail: k.matchedTerms.length ? `Terms: ${terms(k)}` : "No capability term matched",
  };
}

function terms(k: ReturnType<typeof keywordMatch>): string {
  return [...new Set(k.matchedTerms.map((m) => m.term))].slice(0, 5).join(", ");
}

export function llmPrediction(priority: string | null, variant: string): BinaryLabel | null {
  if (!priority) return null;
  if (priority === "HIGH" || priority === "MEDIUM") return "WORTH_REVIEWING";
  if (priority === "INSUFFICIENT_INFO" && variant === "high-medium-or-insufficient") return "WORTH_REVIEWING";
  return "NOT_RELEVANT";
}

export function semanticPrediction(score: number, threshold: number): BinaryLabel {
  return score >= threshold ? "WORTH_REVIEWING" : "NOT_RELEVANT";
}

/** Text used to embed one catalog entry. */
export function catalogEmbeddingText(c: Capability): string {
  return `${c.name}. ${c.description} Applications: ${c.applications.join(", ")}.`;
}
