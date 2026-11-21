import type { Ratio } from "@/lib/evaluation/metrics";
import type { Progress } from "@/lib/evaluation/queries";
import type { RunView } from "@/lib/evaluation/report";
import type { RunMetrics } from "@/lib/evaluation/run-types";

export function pct(v: number | null | undefined, digits = 0): string {
  return v === null || v === undefined ? "–" : `${(v * 100).toFixed(digits)}%`;
}

export function RatioCell({ r }: { r: Ratio }) {
  if (r.value === null) return <span title={r.reason}>Not defined</span>;
  return (
    <span>
      <strong>{pct(r.value)}</strong> <span className="text-ink-2">({r.numerator}/{r.denominator})</span>
      {r.ci95 && <span className="block text-xs text-ink-2">95% range {pct(r.ci95.low)}–{pct(r.ci95.high)}</span>}
    </span>
  );
}

export function ProgressBlock({ progress }: { progress: Progress }) {
  const pctDone = progress.total ? Math.round((progress.labelled / progress.total) * 100) : 0;
  return (
    <div className="grid gap-2" data-testid="eval-progress">
      <p className="text-sm">
        <strong>{progress.labelled} of {progress.total} labelled</strong> · {progress.scorable} count in the results · {progress.unsure} unsure
        {" "}· TEST {progress.perSplit.TEST.scorable} of {progress.perSplit.TEST.total} · DEV {progress.perSplit.DEV.scorable} of {progress.perSplit.DEV.total}
        {progress.textChanged > 0 ? <> · <strong className="text-orange">{progress.textChanged} text changed, please check again</strong></> : null}
      </p>
      <p className="text-sm">Labels changed after seeing the hint: {progress.edited.TEST + progress.edited.DEV} ({progress.edited.TEST} TEST, {progress.edited.DEV} DEV). Scores use the first blind choice.</p>
      <div className="h-2 overflow-hidden rounded-full bg-grey-bg" role="progressbar" aria-label="Labelled notices" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.labelled}>
        <div className="h-full bg-teal" style={{ width: `${pctDone}%` }} />
      </div>
    </div>
  );
}

export function HeadlineCard({ run }: { run: RunView }) {
  const name = run.config.name;
  if (run.metrics.notRun) {
    return (
      <div className="grid content-start gap-2 rounded-[6px] border border-dashed border-ink-3 bg-surface p-4" data-testid="headline-card">
        <h3 className="font-semibold">{name}</h3>
        <p className="text-sm"><strong>Not run:</strong> {run.metrics.reason}</p>
      </div>
    );
  }
  if (run.metrics.incomplete) {
    return (
      <div className="grid content-start gap-2 rounded-[6px] border border-dashed border-orange bg-surface p-4" data-testid="headline-card">
        <h3 className="font-semibold">{name}</h3>
        <p className="text-sm">
          <strong>Incomplete: {run.metrics.missing} of {run.metrics.scorable} predictions missing.</strong> No numbers are shown, because
          they would not be comparable with the other methods.
        </p>
      </div>
    );
  }
  const m = run.metrics as RunMetrics;
  return (
    <div className="grid content-start gap-2 rounded-[6px] border border-line bg-surface p-4" data-testid="headline-card">
      <h3 className="font-semibold">{name}</h3>
      <p className="text-lg leading-snug">
        {m.relevantTotal > 0 ? <>Found <strong>{m.tp} of {m.relevantTotal}</strong> relevant tenders</> : <>No relevant tenders in the labelled TEST notices</>}
      </p>
      <p className={`text-sm font-semibold ${m.fn > 0 ? "text-orange" : "text-teal-text"}`}>
        {m.fn === 0 ? "No missed opportunities" : `Missed ${m.fn} relevant ${m.fn === 1 ? "tender" : "tenders"}`}
      </p>
      <p className="text-sm">You would read <strong>{m.mustRead.numerator} of {m.n}</strong> notices ({pct(m.mustRead.value)}).</p>
      <p className="text-xs text-ink-2">
        Recall {pct(m.recall.value)} · precision {pct(m.precision.value)} · F1 {pct(m.f1.value)} · n = {m.n}
        {m.excludedNoPrediction > 0 ? ` · ${m.excludedNoPrediction} without a prediction left out` : ""}
      </p>
    </div>
  );
}

export function Confusion({ run }: { run: RunView }) {
  if (run.metrics.notRun || run.metrics.incomplete) return null;
  const m = run.metrics as RunMetrics;
  const cell = "rounded-[4px] p-2 text-center";
  return (
    <figure className="grid gap-2 rounded-[6px] border border-line bg-surface p-3" aria-label={`Confusion matrix: ${run.config.name}`}>
      <figcaption className="text-sm font-semibold">{run.config.name}</figcaption>
      <div className="grid grid-cols-[auto_1fr_1fr] gap-1 text-xs">
        <span />
        <span className="text-center font-semibold">Flagged</span>
        <span className="text-center font-semibold">Not flagged</span>
        <span className="self-center pr-1 font-semibold">Relevant (your label)</span>
        <span className={`${cell} bg-mint`}><strong className="block text-base">{m.tp}</strong>found</span>
        <span className={`${cell} bg-[#fbe3d6] text-orange`}><strong className="block text-base">{m.fn}</strong>missed</span>
        <span className="self-center pr-1 font-semibold">Not relevant</span>
        <span className={`${cell} bg-amber-bg text-amber-text`}><strong className="block text-base">{m.fp}</strong>extra reads</span>
        <span className={`${cell} bg-grey-bg`}><strong className="block text-base">{m.tn}</strong>correctly skipped</span>
      </div>
    </figure>
  );
}
