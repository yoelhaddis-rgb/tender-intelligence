import { formatDateTime } from "@/lib/tenders/format";
import type { TenderDetail } from "@/lib/tenders/queries";
import { DECISION_LABELS } from "@/lib/tenders/types";

/** All saved decisions for one tender, newest first. */
export function DecisionHistory({ decisions }: { decisions: TenderDetail["decisions"] }) {
  return (
    <div className="mt-6 border-t border-line pt-4">
      <h3 className="text-sm font-semibold">Decision history</h3>
      {decisions.length === 0 ? (
        <p className="mt-1 text-sm text-ink-2">No decision yet. This tender is still open.</p>
      ) : (
        <ol className="mt-2 space-y-3" data-testid="decision-history">
          {decisions.map((d, index) => (
            <li key={d.id} className="text-sm">
              <p>
                <strong>{DECISION_LABELS[d.decision]}</strong>
                {index === 0 ? <span className="text-ink-2"> (latest)</span> : null}
                <span className="text-ink-2">
                  {" "}
                  · {formatDateTime(d.createdAt)} · {d.reviewer}
                </span>
              </p>
              {d.note ? <p className="mt-0.5 whitespace-pre-line text-ink-2">{d.note}</p> : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
