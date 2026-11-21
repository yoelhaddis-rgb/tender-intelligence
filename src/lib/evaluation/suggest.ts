import type { Capability } from "@/lib/catalog/schema";
import { buildCapabilityTerms, DEFAULT_KEYWORD_CONFIG, termRegex } from "@/lib/matching/keyword";

/**
 * Label SUGGESTIONS for the evaluation dataset (docs/labelling-rubric.md).
 *
 * To avoid circular evaluation, a suggestion is built ONLY from the notice text and the public capability
 * catalog. It never reads the LLM analysis that is being evaluated. Every suggestion is an assistant
 * suggestion that needs human confirmation; the metrics only use labels a person confirmed or changed.
 *
 * Note: the term lists are the same catalog terms the keyword baseline uses. If a person simply clicks
 * "agree" every time, the keyword baseline would look better than it is. The labelling page therefore
 * asks the person to read the notice text, and EVALUATION.md lists this as a limitation.
 */

export const SUGGESTION_VERSION = "rubric-terms-v1";
export const SUGGESTION_NOTE = "Assistant suggestion, needs human confirmation.";

export type SuggestedLabel = "WORTH_REVIEWING" | "NOT_RELEVANT" | "UNSURE";

export type SuggestionEvidence = {
  /** Catalog term that matched. */
  term: string;
  /** The exact text found in the notice. */
  match: string;
  capabilityId: string;
  capabilityName: string;
  brand: string;
  /** Short piece of notice text around the match. */
  snippet: string;
  /** "strong" = specific term; "weak" = short abbreviation that can mean other things. */
  strength: "strong" | "weak";
};

export type Suggestion = {
  suggestedLabel: SuggestedLabel;
  rationale: string;
  evidence: SuggestionEvidence[];
  /** General field words found (wastewater, sewer, …). Not enough on their own. */
  domainWords: string[];
  version: typeof SUGGESTION_VERSION;
};

/** The only input a suggestion may use: the public notice fields. */
export type SuggestionInput = {
  title: string;
  /** analysisText (title, buyer, CPV and description), or the description. */
  text: string;
};

/** Below this many characters, a notice with only field words is "cannot tell". */
export const SHORT_TEXT_CHARS = 400;
const SNIPPET_RADIUS = 70;

/** Short all-caps abbreviations (MBR, BMA, CSO, RWZI) can mean other things (BMA = Brandmeldeanlage). */
export function isShortAbbreviation(term: string): boolean {
  return /^[A-ZÄÖÜ]{2,4}$/.test(term.trim());
}

function snippetAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - SNIPPET_RADIUS);
  const end = Math.min(text.length, index + length + SNIPPET_RADIUS);
  const body = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${body}${end < text.length ? "…" : ""}`;
}

function quoted(list: string[]): string {
  return list.map((t) => `“${t}”`).join(", ");
}

export function suggestLabel(input: SuggestionInput, catalog: readonly Capability[]): Suggestion {
  const text = input.text.trim() ? input.text : input.title;
  const names = new Map(catalog.map((c) => [c.id, c.name]));
  const evidence: SuggestionEvidence[] = [];
  const seen = new Set<string>();

  for (const cap of buildCapabilityTerms(catalog)) {
    for (const { term } of cap.terms) {
      const found = termRegex(term).exec(text);
      if (!found) continue;
      const key = `${cap.capabilityId}|${found[0].toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      evidence.push({
        term,
        match: found[0],
        capabilityId: cap.capabilityId,
        capabilityName: names.get(cap.capabilityId) ?? cap.capabilityId,
        brand: cap.brand,
        snippet: snippetAround(text, found.index, found[0].length),
        strength: isShortAbbreviation(term) ? "weak" : "strong",
      });
    }
  }

  const domainWords = DEFAULT_KEYWORD_CONFIG.domainTerms.filter((t) => termRegex(t).test(text));
  const strong = evidence.filter((e) => e.strength === "strong");
  const weak = evidence.filter((e) => e.strength === "weak");
  const base = { evidence, domainWords, version: SUGGESTION_VERSION } as const;

  if (strong.length > 0) {
    const caps = [...new Set(strong.map((e) => e.capabilityName))];
    return {
      ...base,
      suggestedLabel: "WORTH_REVIEWING",
      rationale:
        `${SUGGESTION_NOTE} The notice uses words from the capability list: ${quoted([...new Set(strong.map((e) => e.match))])} ` +
        `(${caps.slice(0, 3).join("; ")}). Check that the buyer really asks for this item, or that it is a clear part of the works.`,
    };
  }
  if (weak.length > 0) {
    return {
      ...base,
      suggestedLabel: "UNSURE",
      rationale:
        `${SUGGESTION_NOTE} Only a short abbreviation matched: ${quoted([...new Set(weak.map((e) => e.match))])}. ` +
        "Abbreviations can mean something else (for example BMA = Brandmeldeanlage, a fire alarm). Read the text to decide.",
    };
  }
  if (domainWords.length > 0 && text.length < SHORT_TEXT_CHARS) {
    return {
      ...base,
      suggestedLabel: "UNSURE",
      rationale:
        `${SUGGESTION_NOTE} The notice is in the right field (${quoted(domainWords)}), but the text is very short ` +
        `(${text.length} characters). It may not be possible to tell from the notice.`,
    };
  }
  if (domainWords.length > 0) {
    return {
      ...base,
      suggestedLabel: "NOT_RELEVANT",
      rationale:
        `${SUGGESTION_NOTE} The notice is in the right field (${quoted(domainWords)}), but it names no product or component ` +
        "from the capability list. Choose Worth reviewing if the text clearly includes one in other words.",
    };
  }
  return {
    ...base,
    suggestedLabel: "NOT_RELEVANT",
    rationale: `${SUGGESTION_NOTE} No word from the capability list and no wastewater, sewer or flood word was found.`,
  };
}
