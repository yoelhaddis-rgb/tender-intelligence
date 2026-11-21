import type { AnalysisOutput, Match } from "./schema";

/** Quotes shorter than this (after normalising) do not count as evidence: too easy to find by chance. */
export const MIN_QUOTE_CHARS = 5;

/**
 * Normalise text so that small layout differences do not break a quote check:
 * Unicode form, case, smart quotes, dashes, soft hyphens, words split by a hyphen at a line break,
 * and all whitespace. It does NOT fix spelling or word order, so a paraphrase still fails.
 */
export function normalizeForEvidence(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/­/g, "") // soft hyphen
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/(\p{L})-[ \t]*\r?\n\s*(\p{Ll})/gu, "$1$2") // "Regen-\nüberlauf" -> "Regenüberlauf"
    .replace(/(\p{L})-[ \t]*\r?\n\s*(\p{Lu}|\p{N})/gu, "$1-$2") // "MBR-\nAnlage" -> "MBR-Anlage"
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function stripOuterQuotes(text: string): string {
  return text.replace(/^["'\s]+/, "").replace(/["'\s]+$/, "");
}

/**
 * True when the quote appears in the source text (after normalising).
 * A quote may skip text with "..." or "…"; then every part must appear, in order.
 */
export function isQuoteInSource(quote: string, source: string): boolean {
  const normSource = normalizeForEvidence(source);
  const parts = normalizeForEvidence(quote)
    .split(/\.\.\.|…/)
    .map((p) => stripOuterQuotes(p).trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return false;
  if (parts.join("").length < MIN_QUOTE_CHARS) return false;
  let from = 0;
  for (const part of parts) {
    const at = normSource.indexOf(part, from);
    if (at === -1) return false;
    from = at + part.length;
  }
  return true;
}

export type VerifiedMatch = Match & { evidenceVerified: boolean };

export type EvidenceCheck = {
  matches: VerifiedMatch[];
  verifiedCount: number;
  /** Set when the AI says HIGH but none of its quotes can be found in the tender text. */
  evidenceWarning?: string;
};

/**
 * Check every evidence quote against the text the model actually saw.
 * The AI priority is never changed here; a warning is exposed instead.
 */
export function verifyEvidence(output: AnalysisOutput, sourceText: string): EvidenceCheck {
  const matches = output.matches.map((m) => ({
    ...m,
    evidenceVerified: isQuoteInSource(m.evidenceQuote, sourceText),
  }));
  const verifiedCount = matches.filter((m) => m.evidenceVerified).length;
  const check: EvidenceCheck = { matches, verifiedCount };
  if (output.priority === "HIGH" && verifiedCount === 0) {
    check.evidenceWarning =
      "The AI rated this HIGH, but none of its quotes could be found in the tender text. Check the source before you rely on it.";
  }
  return check;
}
