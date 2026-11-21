import type { Capability } from "@/lib/catalog/schema";

/**
 * Keyword baseline: a transparent, rule-based comparison method for the AI.
 * It only SUGGESTS. "NOT_RELEVANT" is a prediction for evaluation, never a filter: nothing is hidden or deleted.
 */

export type TermSource = "synonym-de" | "synonym-nl" | "synonym-en" | "product-name";

export type CapabilityTerms = {
  capabilityId: string;
  brand: Capability["brand"];
  terms: { term: string; source: TermSource }[];
};

export type KeywordConfig = {
  /** Terms that are ignored everywhere (too ambiguous). Lower case. */
  excludeTerms: string[];
  /** General domain words (sewer, wastewater, …). A hit alone gives MEDIUM, not HIGH. */
  domainTerms: string[];
  /** Extra terms per capability id, added to the catalog terms. */
  extraTerms: Record<string, string[]>;
};

export const DEFAULT_KEYWORD_CONFIG: KeywordConfig = {
  // "paul" is a product name in the catalog, but also a common first name.
  excludeTerms: ["paul"],
  domainTerms: [
    // DE
    "Abwasser", "Kläranlage", "Kanalisation", "Kanalnetz", "Mischwasser", "Regenwasser", "Niederschlagswasser",
    "Hochwasserschutz", "Regenüberlaufbecken", "Regenrückhaltebecken",
    // NL
    "afvalwater", "rioolwater", "riolering", "rioolwaterzuivering", "hemelwater", "overstort", "waterkering",
    // EN
    "wastewater", "sewage", "sewer", "stormwater", "storm water", "combined sewer overflow", "flood protection",
  ],
  extraTerms: {},
};

/** Product names in brackets in the catalog name, e.g. "(HydroSlide, HydroEddy)" -> ["HydroSlide", "HydroEddy"]. */
function productNames(name: string): string[] {
  const inBrackets = name.match(/\(([^)]*)\)/g) ?? [];
  return inBrackets.flatMap((b) =>
    b
      .slice(1, -1)
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length >= 3),
  );
}

/** Build the term list per capability from the catalog synonyms and the product names. */
export function buildCapabilityTerms(catalog: readonly Capability[], config: KeywordConfig = DEFAULT_KEYWORD_CONFIG): CapabilityTerms[] {
  const excluded = new Set(config.excludeTerms.map((t) => t.toLowerCase()));
  return catalog.map((c) => {
    const raw: { term: string; source: TermSource }[] = [
      ...c.synonyms.de.map((term) => ({ term, source: "synonym-de" as const })),
      ...c.synonyms.nl.map((term) => ({ term, source: "synonym-nl" as const })),
      ...c.synonyms.en.map((term) => ({ term, source: "synonym-en" as const })),
      ...productNames(c.name).map((term) => ({ term, source: "product-name" as const })),
      ...(config.extraTerms[c.id] ?? []).map((term) => ({ term, source: "synonym-en" as const })),
    ];
    const seen = new Set<string>();
    const terms = raw.filter(({ term }) => {
      const k = term.toLowerCase();
      if (excluded.has(k) || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return { capabilityId: c.id, brand: c.brand, terms };
  });
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Regex for one term with Unicode word boundaries (works for ä, ö, ü, ß).
 * Spaces and hyphens inside a term match each other ("MBR-Anlage" = "MBR Anlage").
 * A short inflection ending is allowed (German/Dutch plural or genitive: -e, -en, -n, -s, -es, -er, -ern).
 */
export function termRegex(term: string): RegExp {
  const body = term
    .trim()
    .split(/[\s-]+/)
    .map(escapeRegExp)
    .join("[\\s\\-]+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?:e|en|n|s|es|er|ern)?(?![\\p{L}\\p{N}])`, "iu");
}

export type KeywordLevel = "HIGH" | "MEDIUM" | "LOW";

export type KeywordResult = {
  matchedTerms: { term: string; capabilityId: string; source: TermSource }[];
  domainTerms: string[];
  capabilities: string[];
  predicted: "WORTH_REVIEWING" | "NOT_RELEVANT";
  level: KeywordLevel;
  rule: string;
};

/**
 * Score one text.
 * - HIGH: a product name matched, or 2+ different terms of one capability matched.
 * - MEDIUM: one capability term matched, or only general domain words matched.
 * - LOW: nothing matched. Predicted NOT_RELEVANT (a suggestion; the tender stays in the list).
 */
export function keywordMatch(
  text: string,
  catalog: readonly Capability[],
  config: KeywordConfig = DEFAULT_KEYWORD_CONFIG,
): KeywordResult {
  const matchedTerms: KeywordResult["matchedTerms"] = [];
  for (const cap of buildCapabilityTerms(catalog, config)) {
    for (const { term, source } of cap.terms) {
      if (termRegex(term).test(text)) matchedTerms.push({ term, capabilityId: cap.capabilityId, source });
    }
  }
  const domainTerms = config.domainTerms.filter((t) => termRegex(t).test(text));
  const perCap = new Map<string, Set<string>>();
  for (const m of matchedTerms) {
    const set = perCap.get(m.capabilityId) ?? new Set<string>();
    set.add(m.term.toLowerCase());
    perCap.set(m.capabilityId, set);
  }
  const capabilities = [...perCap.keys()];
  const productHit = matchedTerms.some((m) => m.source === "product-name");
  const strongCap = [...perCap.values()].some((s) => s.size >= 2);

  let level: KeywordLevel;
  let rule: string;
  if (productHit || strongCap) {
    level = "HIGH";
    rule = productHit ? "product name matched" : "2+ terms of one capability matched";
  } else if (capabilities.length > 0) {
    level = "MEDIUM";
    rule = "one capability term matched";
  } else if (domainTerms.length > 0) {
    level = "MEDIUM";
    rule = "only general domain words matched";
  } else {
    level = "LOW";
    rule = "no term matched";
  }
  return {
    matchedTerms,
    domainTerms,
    capabilities,
    predicted: level === "LOW" ? "NOT_RELEVANT" : "WORTH_REVIEWING",
    level,
    rule,
  };
}
