import type { Capability } from "@/lib/catalog/schema";
import type { DatasetItem, Split, Stratum } from "./dataset";
import { suggestLabel, SUGGESTION_VERSION, type Suggestion } from "./suggest";

/** The saved, reproducible definition of a dataset (src/fixtures/eval/dataset-v1.json). */
export type DatasetDefinition = {
  datasetVersion: string;
  createdAt: string;
  seed: string;
  sampling: string;
  biasWarning: string;
  pool: { description: string; size: number; strata: Record<Stratum, number> };
  quotas: Record<Stratum, number>;
  items: (DatasetItem & { contentHash: string })[];
  syntheticSanityCheck: { note: string; sourceIds: string[] };
  /** File with the exact input records (normalised fields + raw TED JSON), e.g. dataset-v1-records.json. */
  recordsFile?: string;
};

type TenderText = { id: string; title: string; analysisText: string; description: string };

/**
 * The small part of the database the suggestion step may read. On purpose there is NO access to the
 * Analysis table: suggestions must not depend on the LLM output that is being evaluated.
 */
export type SuggestionSource = {
  tender: {
    findMany(args: {
      where: { id: { in: string[] } };
      select: { id: true; title: true; analysisText: true; description: true };
    }): Promise<TenderText[]>;
  };
};

/** Build suggestions for the given tenders, from notice text and catalog only. */
export async function buildSuggestions(
  db: SuggestionSource,
  tenderIds: string[],
  catalog: readonly Capability[],
): Promise<Map<string, Suggestion>> {
  const tenders = await db.tender.findMany({
    where: { id: { in: tenderIds } },
    select: { id: true, title: true, analysisText: true, description: true },
  });
  return new Map(
    tenders.map((t) => [
      t.id,
      suggestLabel({ title: t.title, text: t.analysisText.trim() ? t.analysisText : `${t.title}\n${t.description}` }, catalog),
    ]),
  );
}

export function suggestionFields(s: Suggestion) {
  return {
    suggestedLabel: s.suggestedLabel,
    rationale: s.rationale,
    evidence: JSON.stringify(s.evidence),
    suggestionVersion: SUGGESTION_VERSION,
  };
}

export type ApplySummary = {
  created: number;
  updated: number;
  keptHumanLabels: number;
  missing: string[];
  removedUnlabelled: number;
  perSplit: Record<Split, number>;
};
