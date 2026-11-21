import { AnalyzeTenderForm } from "@/components/AnalyzeTenderForm";
import { localAnalysisEnabled } from "@/lib/ai/local-analysis";
import { SyntheticTag } from "@/components/SyntheticTag";
import { formatDateTime } from "@/lib/tenders/format";
import type { TenderDetail } from "@/lib/tenders/queries";

function BulletList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Right-hand mint panel: what the AI suggests, with checkable evidence. */
export async function AssessmentPanel({
  tenderId,
  analysis,
}: {
  tenderId: string;
  analysis: TenderDetail["analysis"];
}) {
  return (
    <section aria-labelledby="assessment-heading" className="rounded-card border border-mint-line bg-mint p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="assessment-heading" className="text-lg font-semibold">
          AI assessment
        </h2>
        {analysis?.isFixture ? <SyntheticTag label="Simulated analysis (fixture)" /> : null}
        {analysis && !analysis.isFixture && analysis.isRecorded ? <SyntheticTag label="Recorded result" /> : null}
      </div>

      {await localAnalysisEnabled() ? (
        <AnalyzeTenderForm key={tenderId} tenderId={tenderId} />
      ) : (
        <p className="my-3 text-sm text-ink-2">Recorded replay is available in the local app.</p>
      )}

      {!analysis ? (
        <div className="mt-3 rounded-[4px] border border-dashed border-mint-line bg-surface p-4">
          <p className="font-semibold">No assessment yet</p>
          <p className="mt-1 text-sm text-ink-2">
            This tender has no AI assessment. You can still read the original notice and make your own decision.
          </p>
        </div>
      ) : (
        <>
          <p className="mt-1 text-xs text-ink-2">
            Model: {analysis.model ?? "unknown"} · Prompt version: {analysis.promptVersion ?? "unknown"} ·{" "}
            {formatDateTime(analysis.createdAt)}
          </p>

          {analysis.isStale ? (
            <p className="mt-3 rounded-[4px] bg-amber-bg px-3 py-2 text-sm text-amber-text">
              This analysis is out of date. Review the original notice before relying on it.
            </p>
          ) : null}

          {!analysis.output ? (
            <p className="mt-3 rounded-[4px] bg-amber-bg px-3 py-2 text-sm text-amber-text">
              The saved analysis could not be read. Please review the original notice yourself.
            </p>
          ) : (
            <>
              <p className="mt-4 text-sm leading-6">{analysis.output.summary}</p>
              <p className="mt-2 text-sm leading-6 text-ink-2">{analysis.output.explanation}</p>

              {analysis.output.evidenceWarning && (
                <p className="mt-3 rounded-[4px] bg-amber-bg px-3 py-2 text-sm text-amber-text">
                  {analysis.output.evidenceWarning}
                </p>
              )}
              {analysis.output.matches.length > 0 ? (
                <div className="mt-5">
                  <h3 className="text-sm font-semibold">Where the notice matches</h3>
                  <ol className="mt-2 space-y-3">
                    {analysis.output.matches.map((match, index) => {
                      const id = index + 1;
                      const found = match.evidenceVerified;
                      return (
                        <li key={id} className="rounded-[4px] border border-mint-line bg-surface p-3 text-sm">
                          <p className="flex items-start gap-2">
                            <span
                              aria-hidden="true"
                              className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-teal-deep text-[11px] font-bold text-white"
                            >
                              {id}
                            </span>
                            <span>
                              <span className="sr-only">{`Evidence ${id}: `}</span>
                              <strong>{match.capability}</strong>
                              <span className="text-ink-2"> · {match.brand}</span>
                            </span>
                          </p>
                          <p className="mt-1.5 pl-7 leading-6">{match.reason}</p>
                          {match.evidenceQuote ? (
                            <blockquote className="mt-1.5 border-l-2 border-mint-line pl-3 font-serif text-[13px] text-ink-2">
                              “{match.evidenceQuote}”
                            </blockquote>
                          ) : null}
                          <p className="mt-1.5 pl-7">
                            {found ? (
                              <span className="font-semibold text-teal-deep">
                                <span aria-hidden="true">✓ </span>Quote found in source
                              </span>
                            ) : (
                              <span className="inline-block rounded-[4px] bg-amber-bg px-2 py-1 text-xs font-semibold text-amber-text">
                                <span aria-hidden="true">⚠ </span>Quote not found in source — check manually
                              </span>
                            )}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : (
                <p className="mt-5 text-sm text-ink-2">The AI found no clear match with the Martin or Steinhardt range.</p>
              )}

              <BulletList title="Missing before a sales call" items={analysis.output.missingInformation} />
              <BulletList title="Risks" items={analysis.output.riskFactors} />

              <div className="mt-5">
                <h3 className="text-sm font-semibold">Recommended action</h3>
                <p className="mt-1 text-sm leading-6">{analysis.output.recommendedAction}</p>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
