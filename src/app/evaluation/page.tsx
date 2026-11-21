import Link from "next/link";
import { Confusion, HeadlineCard, pct, ProgressBlock, RatioCell } from "@/components/evaluation/ReportParts";
import { getEvaluationData, type RunView } from "@/lib/evaluation/queries";
import { MIN_CONFIRMED_LABELS, type RunMetrics } from "@/lib/evaluation/run-types";
import { VARIANTS } from "@/lib/evaluation/methods";
import { formatDateTime } from "@/lib/tenders/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Evaluation · Tender Intelligence" };

const LABEL_WORDS: Record<string, string> = { WORTH_REVIEWING: "Worth reviewing", NOT_RELEVANT: "Not relevant", UNSURE: "Unsure" };

function shortName(key: string): string {
  const [family, variant] = key.split(":");
  return VARIANTS.find((v) => v.family === family && v.variant === variant)?.name ?? key;
}

function eur(v: number | null | undefined): string {
  return v === null || v === undefined ? "Unknown" : `€${v.toFixed(v > 0 && v < 0.01 ? 5 : 2)}`;
}

function seconds(ms: number | undefined): string {
  if (ms === undefined) return "–";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function ComparisonTable({ runs }: { runs: RunView[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr><th>Method</th><th>Recall (found)</th><th>Precision (flag was right)</th><th>F1</th><th>n</th><th>Left out</th></tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            if (r.metrics.notRun) return <tr key={r.id}><td>{r.config.name}</td><td colSpan={5}>Not run: {r.metrics.reason}</td></tr>;
            const m = r.metrics as RunMetrics;
            return (
              <tr key={r.id}>
                <td>
                  <strong>{r.config.name}</strong>
                  <span className="block text-xs text-ink-2">{r.config.rule}{r.config.threshold !== undefined ? ` Threshold ${r.config.threshold.toFixed(3)} (from DEV).` : ""}</span>
                </td>
                <td><RatioCell r={m.recall} /></td>
                <td><RatioCell r={m.precision} /></td>
                <td>{m.f1.value === null ? <span title={m.f1.reason}>Not defined</span> : <strong>{pct(m.f1.value)}</strong>}</td>
                <td>{m.n}</td>
                <td className="text-xs">{m.excludedUnsure} unsure{m.excludedNoPrediction ? `, ${m.excludedNoPrediction} no prediction` : ""}{m.excludedUnconfirmed ? `, ${m.excludedUnconfirmed} not labelled` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function EvaluationPage() {
  const data = await getEvaluationData();
  const hasResults = data.test.length > 0;
  const primary = data.test.filter((r) => r.config.primary);
  const ran = data.test.filter((r) => !r.metrics.notRun);
  const lastRun = data.test.reduce<Date | null>((d, r) => (!d || r.startedAt > d ? r.startedAt : d), null);

  return (
    <article className="report" style={{ maxWidth: "68rem" }}>
      <h1>Evaluation</h1>
      <p>
        How well do keyword search, semantic search and the AI find the notices a sales engineer should read? We compare them on a fixed set of
        real TED notices that a person labelled. The two numbers that matter most: <strong>missed opportunities</strong> and
        <strong> how many notices a person still has to read</strong>.
      </p>

      {data.testData && (
        <p className="rounded-[6px] border border-amber-text bg-amber-bg p-3 text-sm font-semibold text-amber-text" data-testid="test-data-banner">
          Test data (dataset “{data.datasetVersion}”). These numbers come from fake test labels and are not real results.
        </p>
      )}

      <section aria-labelledby="progress-h">
        <h2 id="progress-h">Labelling</h2>
        {data.datasetVersion ? <ProgressBlock progress={data.progress} /> : <p>No evaluation dataset yet. Run <code>npm run eval:build-dataset</code>.</p>}
        <p><Link href="/evaluation/labels">Open the labelling page</Link></p>
      </section>

      {!hasResults ? (
        <section aria-labelledby="empty-h" data-testid="eval-empty">
          <h2 id="empty-h">No results yet. Label the dataset first.</h2>
          <p>
            Results appear only after a real run on labels that a person confirmed. Label at least {MIN_CONFIRMED_LABELS} TEST and {MIN_CONFIRMED_LABELS} DEV
            notices (Unsure does not count), then run <code>npm run eval:run -- --split TEST --method all</code>.
          </p>
        </section>
      ) : (
        <>
          <section aria-labelledby="headline-h">
            <h2 id="headline-h">Results on the TEST split</h2>
            <p className="text-sm text-ink-2">Last run {formatDateTime(lastRun)}. Only notices with a confirmed label count; Unsure is left out.</p>
            <div className="report-grid">{primary.map((r) => <HeadlineCard key={r.id} run={r} />)}</div>
          </section>

          <section aria-labelledby="compare-h">
            <h2 id="compare-h">Comparison</h2>
            <p className="text-sm">
              <strong>Recall</strong>: share of relevant notices the method found. <strong>Precision</strong>: share of flagged notices that were relevant.
              <strong> F1</strong>: one number that balances both. The <strong>95% range</strong> (Wilson interval) shows how uncertain each number is with so few notices.
            </p>
            <ComparisonTable runs={data.test} />
          </section>

          {ran.length > 0 && (
            <section aria-labelledby="cm-h">
              <h2 id="cm-h">What each method got right and wrong</h2>
              <div className="report-grid">{ran.map((r) => <Confusion key={r.id} run={r} />)}</div>
            </section>
          )}

          <section aria-labelledby="err-h">
            <h2 id="err-h">Error analysis (TEST)</h2>
            <p className="text-sm">Every notice that at least one method got wrong. Missed relevant notices come first.</p>
            {data.errors.length === 0 ? <p>No errors on the labelled TEST notices.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="error-table">
                  <thead><tr><th>Notice</th><th>Your label</th><th>Predictions</th><th>Labeler note</th><th>AI explanation</th></tr></thead>
                  <tbody>
                    {data.errors.map((e) => (
                      <tr key={e.tenderId} className="align-top">
                        <td className="min-w-48">
                          <Link href={`/tenders/${e.tenderId}`}>{e.title}</Link>
                          {e.sourceUrl && <a className="block text-xs" href={e.sourceUrl} target="_blank" rel="noreferrer">TED {e.publicationNumber}</a>}
                        </td>
                        <td>{LABEL_WORDS[e.label] ?? e.label}</td>
                        <td className="min-w-56">
                          <ul className="grid gap-0.5 text-xs">
                            {e.predictions.map((p) => (
                              <li key={p.key} className={p.wrong ? "font-semibold text-orange" : "text-ink-2"}>
                                {shortName(p.key)}: {p.predicted === null ? "no prediction" : p.predicted === "WORTH_REVIEWING" ? "flagged" : "not flagged"}{p.wrong ? " ✗" : " ✓"}
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className="min-w-40 text-xs">{e.note || <span className="text-ink-3">No note</span>}{e.labeler ? <span className="block text-ink-3">{e.labeler}</span> : null}</td>
                        <td className="min-w-64 text-xs">{e.llmExplanation ? <>{e.llmPriority && <strong>{e.llmPriority}: </strong>}{e.llmExplanation}</> : <span className="text-ink-3">No AI analysis</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="cost-h">
            <h2 id="cost-h">Cost and time per method (TEST notices)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th>Method</th><th>Tokens in / out</th><th>Actual cost</th><th>Paid-tier equivalent</th><th>Time</th><th>How measured</th></tr></thead>
                <tbody>
                  {data.test.filter((r) => r.config.primary).map((r) => r.metrics.notRun ? (
                    <tr key={r.id}><td>{r.config.name}</td><td colSpan={5}>Not run</td></tr>
                  ) : (
                    <tr key={r.id} className="align-top">
                      <td>{r.config.name}</td>
                      <td>{(r.metrics as RunMetrics).cost.inputTokens ?? "Not reported"} / {(r.metrics as RunMetrics).cost.outputTokens ?? "–"}</td>
                      <td>{eur((r.metrics as RunMetrics).cost.actualEur)}</td>
                      <td>{eur((r.metrics as RunMetrics).cost.paidEquivalentEur)}</td>
                      <td>{seconds((r.metrics as RunMetrics).cost.timeMs)}</td>
                      <td className="text-xs">{(r.metrics as RunMetrics).cost.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {data.dev.length > 0 && (
            <section aria-labelledby="dev-h">
              <h2 id="dev-h">DEV split (for tuning only)</h2>
              <p className="text-sm">The DEV notices are used to choose the semantic threshold. Numbers on DEV are optimistic and are not the result.</p>
              <ComparisonTable runs={data.dev} />
            </section>
          )}
        </>
      )}

      <section aria-labelledby="lim-h" className="border-l-4 border-l-orange" data-testid="limitations">
        <h2 id="lim-h">Read this before you use the numbers</h2>
        <ul className="grid list-disc gap-1 pl-5 text-sm leading-relaxed">
          <li><strong>Small sample.</strong> {data.progress.total || 48} notices in total, about half in TEST. One notice more or less can move a percentage by 5–10 points. Look at the 95% ranges.</li>
          <li><strong>Not a random sample.</strong> We picked notices on purpose so that enough relevant ones are in the set. In real TED traffic only about 3–5% are relevant (case). Precision and “notices to read” will be worse in daily use.</li>
          <li><strong>Student labels, not Wilo.</strong> The labels come from one student using a public capability list, not from Wilo sales engineers.</li>
          <li><strong>One labeler.</strong> There is no second opinion, so we cannot measure how much two people agree.</li>
          <li><strong>Short TED texts.</strong> Notices are often short summaries. The real tender documents (PDFs) were not read by anyone, human or machine.</li>
          <li><strong>Suggestions can anchor.</strong> The label suggestions use the same catalog words as the keyword search. If a person only clicks “agree”, keyword search looks better than it is.</li>
        </ul>
        <p className="text-sm">Method details: <code>EVALUATION.md</code> and <code>docs/labelling-rubric.md</code> in the project.</p>
      </section>
    </article>
  );
}
