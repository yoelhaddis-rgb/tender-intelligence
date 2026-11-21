import type { AnalysisOutput, Match } from "./schema";

/** Quotes shorter than this (after normalising) do not count as evidence: too easy to find by chance. */
export const MIN_QUOTE_CHARS = 12;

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

/** Match complete words from a single sentence in a single source paragraph. */
export function isQuoteInSource(quote: string, source: string): boolean {
  const normalized = stripOuterQuotes(normalizeForEvidence(quote));
  const words = normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length < 2 || words.join("").length < MIN_QUOTE_CHARS || normalized.includes("...")) return false;
  const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const phrase = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
  return source.split(/\r?\n\s*\r?\n|\r?\n(?=(?:Title|Buyer|CPV codes|Description|Lot \d+)[:\s])/i).some(paragraph =>
    normalizeForEvidence(paragraph).split(/(?<=[.!?。！？])\s*/u).some(sentence => phrase.test(sentence))
  );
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
      "High priority but no verified quote. Check the notice yourself.";
  }
  return check;
}
