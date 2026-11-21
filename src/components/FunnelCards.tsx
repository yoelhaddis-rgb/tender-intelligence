import type { DashboardStats } from "@/lib/tenders/queries";

type Card = { label: string; value: number; note: string; highlight?: boolean };

function percent(part: number, total: number): number {
  return total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0;
}

/** Four funnel cards joined by a short teal "pipe". The pipe is decoration only. */
export function FunnelCards({ stats }: { stats: DashboardStats }) {
  const cards: Card[] = [
    { label: "Imported", value: stats.imported, note: "All tenders in the app" },
    { label: "Worth reviewing", value: stats.worthReviewing, note: "AI suggests high or medium priority", highlight: true },
    { label: "Decided by you", value: stats.decided, note: "You saved a decision" },
    { label: "Closing within 7 days", value: stats.closingSoon, note: "Deadline is close" },
  ];

  return (
    <section aria-label="Funnel" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:flex-nowrap lg:gap-0">
      {cards.map((card, index) => {
        const pct = percent(card.value, stats.imported);
        return (
          <div key={card.label} className="flex flex-1 items-center sm:min-w-[200px] lg:min-w-0">
            {index > 0 ? <span aria-hidden="true" className="hidden h-1 w-5 shrink-0 bg-teal lg:block" /> : null}
            <div className="flex-1 rounded-card border border-line bg-surface p-4">
              <p className="text-sm text-ink-2">{card.label}</p>
              <p className={`mt-1 text-3xl font-semibold leading-none ${card.highlight ? "text-teal-deep" : "text-ink"}`}>
                {card.value}
              </p>
              <p className="mt-2 text-xs text-ink-2">{card.note}</p>
              <div aria-hidden="true" className="mt-3 h-1 rounded-full bg-line-soft">
                <div className="h-1 rounded-full bg-teal" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1 text-xs text-ink-2">{pct}% of imported</p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
