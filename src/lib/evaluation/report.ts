import { VARIANTS } from "./methods";
import { isComparable, type AnyRunMetrics, type ItemResult, type RunConfig, type SnapshotLabel } from "./run-types";

/** Pure helpers that turn a saved snapshot into the report on /evaluation (no database). */

export type RunView = {
  id: string;
  startedAt: Date;
  config: RunConfig;
  metrics: AnyRunMetrics;
  results: ItemResult[];
};

export type ErrorRow = {
  tenderId: string;
  publicationNumber: string;
  title: string;
  sourceUrl: string | null;
  label: string;
  note: string;
  labeler: string | null;
  predictions: { key: string; predicted: string | null; wrong: boolean }[];
  llmExplanation: string | null;
  llmPriority: string | null;
};

export function inVariantOrder(runs: RunView[]): RunView[] {
  const out: RunView[] = [];
  for (const v of VARIANTS) {
    const hit = runs.find((r) => r.config.family === v.family && r.config.variant === v.variant);
    if (hit) out.push(hit);
  }
  return out;
}

/**
 * Error analysis built ONLY from what the snapshot saved: its frozen labels and the predictions of its
 * comparable runs. Current labels in the database are not used, so the table always matches the numbers.
 */
export function buildErrorRows(labels: SnapshotLabel[], testRuns: RunView[]): ErrorRow[] {
  const ran = testRuns.filter((r) => isComparable(r.metrics));
  const wrongIds = new Set<string>();
  for (const r of ran) {
    if (!isComparable(r.metrics)) continue;
    r.metrics.missedTenderIds.forEach((id) => wrongIds.add(id));
    r.metrics.falsePositiveTenderIds.forEach((id) => wrongIds.add(id));
  }
  const byId = new Map(labels.map((l) => [l.tenderId, l]));
  const llm = ran.find((r) => r.config.family === "LLM" && r.config.primary) ?? ran.find((r) => r.config.family === "LLM");
  const errors: ErrorRow[] = [...wrongIds].flatMap((id) => {
    const l = byId.get(id);
    if (!l || !l.label) return [];
    const llmItem = llm?.results.find((x) => x.tenderId === id);
    return [{
      tenderId: id,
      publicationNumber: l.publicationNumber,
      title: l.title,
      sourceUrl: l.sourceUrl,
      label: l.label,
      note: l.note,
      labeler: l.labeler,
      predictions: ran.map((r) => {
        const predicted = r.results.find((x) => x.tenderId === id)?.predicted ?? null;
        return { key: `${r.config.family}:${r.config.variant}`, predicted, wrong: predicted !== null && predicted !== l.label };
      }),
      llmExplanation: llmItem?.explanation ?? null,
      llmPriority: llmItem?.priority ?? null,
    }];
  });
  return errors.sort((x, y) => (x.label === y.label ? x.title.localeCompare(y.title) : x.label === "WORTH_REVIEWING" ? -1 : 1));
}

