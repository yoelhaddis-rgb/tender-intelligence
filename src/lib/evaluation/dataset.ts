import { createHash } from "node:crypto";
import type { Capability } from "@/lib/catalog/schema";
import { keywordMatch } from "@/lib/matching/keyword";
import { isShortAbbreviation } from "./suggest";

/**
 * Builds the FIXED evaluation dataset from imported TED notices (pure, deterministic).
 *
 * The sampling is deliberately NOT random: it is stratified so that enough likely-relevant notices are in
 * the set. This inflates the share of relevant tenders far above reality (the case says 3–5%), so
 * precision on this set is NOT the precision a user would see in daily work. See EVALUATION.md.
 */

export const DATASET_VERSION = "v1";
export const DATASET_SEED = "wilo-tender-intelligence/eval/v1";

export const STRATA = ["LIKELY_RELEVANT", "CLEARLY_IRRELEVANT_LOOKING", "AMBIGUOUS"] as const;
export type Stratum = (typeof STRATA)[number];
export type Split = "DEV" | "TEST";

export const DEFAULT_QUOTAS: Record<Stratum, number> = {
  LIKELY_RELEVANT: 20,
  CLEARLY_IRRELEVANT_LOOKING: 16,
  AMBIGUOUS: 12,
};

/**
 * CPV codes closest to the capability list: wastewater treatment plant works (45252…), sewage works
 * (4523242…), flood-prevention works (452464…), sewer-pipeline works (45232411, 45232400).
 */
export const CORE_CPV_PREFIXES = ["45252", "4523242", "452464", "45232411", "45232400"] as const;

/**
 * Typical "CPV noise": the notice matches our CPV query but is about something else.
 * Each kind is guaranteed at least one place in the irrelevant-looking stratum when the pool has one.
 */
export const NOISE_KINDS: { id: string; label: string; cpv: string[]; words: RegExp }[] = [
  { id: "vacuum-or-lab", label: "Vacuum pump or lab equipment", cpv: ["42122450", "38"], words: /vakuumpump|vacuum pump|laborator/i },
  { id: "chemical-toilet", label: "Chemical / mobile toilets", cpv: ["24955000", "39715"], words: /chemietoilett|mobile toilet|chemische toilet|toilettes? mobiles?/i },
  { id: "school-building", label: "School or other building works", cpv: ["45214", "4521"], words: /schule|school|gymnasium|kita|sporthalle|école|ecole/i },
  { id: "building-services", label: "Heating, electrical or sanitary building services", cpv: ["4523214", "4523222", "45232460", "4531", "4533"], words: /sanitär|heizung|elektro|fernwärme|wärmeversorgung|sanitaire|hvac/i },
];

export type PoolNotice = {
  publicationNumber: string;
  title: string;
  /** analysisText of the tender. */
  text: string;
  cpvCodes: string[];
};

export type Classified = PoolNotice & {
  stratum: Stratum;
  reason: string;
  noiseKind: string | null;
};

export type DatasetItem = {
  publicationNumber: string;
  title: string;
  split: Split;
  stratum: Stratum;
  reason: string;
};

export function seededHash(seed: string, value: string): string {
  return createHash("sha256").update(`${seed}|${value}`).digest("hex");
}

function noiseKindOf(n: PoolNotice): string | null {
  for (const kind of NOISE_KINDS) {
    if (n.cpvCodes.some((c) => kind.cpv.some((p) => c.startsWith(p))) || kind.words.test(n.title)) return kind.id;
  }
  return null;
}

/** Put one notice into a stratum, with a short reason anyone can check by hand. */
export function classifyNotice(n: PoolNotice, catalog: readonly Capability[]): Classified {
  const k = keywordMatch(n.text, catalog);
  const uniq = (terms: string[]) => [...new Map(terms.map((t) => [t.toLowerCase(), t])).values()];
  const strongTerms = uniq(k.matchedTerms.filter((m) => !isShortAbbreviation(m.term)).map((m) => m.term));
  const weakTerms = [...new Set(k.matchedTerms.filter((m) => isShortAbbreviation(m.term)).map((m) => m.term))];
  const core = n.cpvCodes.filter((c) => CORE_CPV_PREFIXES.some((p) => c.startsWith(p)));
  const noiseKind = noiseKindOf(n);

  const context = k.domainTerms.length > 0 || core.length > 0 || strongTerms.length >= 2;
  if (strongTerms.length > 0 && context) {
    const why = k.domainTerms.length > 0 ? `field word ${k.domainTerms[0]}` : core.length > 0 ? `core CPV ${core[0]}` : "2+ capability terms";
    return {
      ...n,
      noiseKind,
      stratum: "LIKELY_RELEVANT",
      reason: `Capability term(s) in text: ${strongTerms.slice(0, 4).join(", ")} (with ${why})`,
    };
  }
  if (core.length > 0 && k.domainTerms.length > 0) {
    return {
      ...n,
      noiseKind,
      stratum: "LIKELY_RELEVANT",
      reason: `Core CPV ${core.slice(0, 2).join(", ")} and field word(s): ${k.domainTerms.slice(0, 3).join(", ")}`,
    };
  }
  if (strongTerms.length === 0 && weakTerms.length === 0 && k.domainTerms.length === 0 && (noiseKind !== null || core.length === 0)) {
    return {
      ...n,
      noiseKind,
      stratum: "CLEARLY_IRRELEVANT_LOOKING",
      reason: noiseKind
        ? `No capability or field word; CPV noise: ${NOISE_KINDS.find((x) => x.id === noiseKind)?.label}`
        : "No capability or field word and no core CPV code",
    };
  }
  const why = strongTerms.length
    ? `One capability term without field context: ${strongTerms.join(", ")}`
    : weakTerms.length
    ? `Only a short abbreviation matched: ${weakTerms.join(", ")}`
    : k.domainTerms.length
      ? `Field word(s) only, no product named: ${k.domainTerms.slice(0, 3).join(", ")}`
      : `Core CPV ${core.slice(0, 2).join(", ")} but no field or capability word`;
  return { ...n, noiseKind, stratum: "AMBIGUOUS", reason: why };
}

/**
 * Select the dataset: per stratum, sort by a seeded hash of the publication number and take the quota.
 * In the irrelevant-looking stratum each noise kind gets one place first (when available).
 * Then each stratum is split half DEV, half TEST (again by seeded hash), so both splits have the same mix.
 * The result does not depend on the order of the pool.
 */
export function selectDataset(
  pool: readonly PoolNotice[],
  catalog: readonly Capability[],
  opts: { seed?: string; quotas?: Record<Stratum, number> } = {},
): { items: DatasetItem[]; poolCounts: Record<Stratum, number>; shortfall: Partial<Record<Stratum, number>> } {
  const seed = opts.seed ?? DATASET_SEED;
  const quotas = opts.quotas ?? DEFAULT_QUOTAS;
  const unique = [...new Map(pool.map((p) => [p.publicationNumber, p])).values()];
  const classified = unique.map((n) => classifyNotice(n, catalog));
  const byHash = (a: Classified, b: Classified) =>
    seededHash(seed, a.publicationNumber).localeCompare(seededHash(seed, b.publicationNumber));

  const poolCounts = { LIKELY_RELEVANT: 0, CLEARLY_IRRELEVANT_LOOKING: 0, AMBIGUOUS: 0 } as Record<Stratum, number>;
  for (const c of classified) poolCounts[c.stratum]++;

  const items: DatasetItem[] = [];
  const shortfall: Partial<Record<Stratum, number>> = {};
  for (const stratum of STRATA) {
    const candidates = classified.filter((c) => c.stratum === stratum).sort(byHash);
    const chosen: Classified[] = [];
    if (stratum === "CLEARLY_IRRELEVANT_LOOKING") {
      for (const kind of NOISE_KINDS) {
        const first = candidates.find((c) => c.noiseKind === kind.id && !chosen.includes(c));
        if (first && chosen.length < quotas[stratum]) chosen.push(first);
      }
    }
    for (const c of candidates) {
      if (chosen.length >= quotas[stratum]) break;
      if (!chosen.includes(c)) chosen.push(c);
    }
    if (chosen.length < quotas[stratum]) shortfall[stratum] = quotas[stratum] - chosen.length;

    const ordered = [...chosen].sort((a, b) =>
      seededHash(`${seed}|split`, a.publicationNumber).localeCompare(seededHash(`${seed}|split`, b.publicationNumber)),
    );
    ordered.forEach((c, i) =>
      items.push({
        publicationNumber: c.publicationNumber,
        title: c.title,
        split: i % 2 === 0 ? "DEV" : "TEST",
        stratum,
        reason: c.reason,
      }),
    );
  }
  return { items, poolCounts, shortfall };
}
