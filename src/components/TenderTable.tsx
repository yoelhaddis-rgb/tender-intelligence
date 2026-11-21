import Link from "next/link";
import { PriorityPill } from "@/components/PriorityPill";
import { SyntheticTag } from "@/components/SyntheticTag";
import { buildQuery, hasActiveFilters, type TenderFilters } from "@/lib/tenders/filters";
import { countryName, daysUntil, describeDays, formatDate, isClosed, shortBrand } from "@/lib/tenders/format";
import type { TenderRow } from "@/lib/tenders/queries";
import { DECISION_LABELS } from "@/lib/tenders/types";

function SortHeader({
  label,
  column,
  filters,
}: {
  label: string;
  column: TenderFilters["sort"];
  filters: TenderFilters;
}) {
  const active = filters.sort === column;
  const nextDir = active && filters.dir === "asc" ? "desc" : "asc";
  const arrow = active ? (filters.dir === "asc" ? "↑" : "↓") : "↕";
  return (
    <Link
      href={`/${buildQuery(filters, { sort: column, dir: nextDir })}`}
      className="inline-flex items-center gap-1 font-semibold hover:underline"
    >
      {label}
      <span aria-hidden="true" className={active ? "text-ink" : "text-ink-3"}>
        {arrow}
      </span>
      <span className="sr-only">{`, sort ${nextDir === "asc" ? "ascending" : "descending"}`}</span>
    </Link>
  );
}

function fitText(row: TenderRow): string {
  if (!row.priority) return "–";
  const brand = shortBrand(row.suggestedBrand);
  if (brand) return brand;
  if (row.priority === "INSUFFICIENT_INFO" || row.opportunityType === "UNKNOWN") return "?";
  return "None";
}

function ariaSort(active: boolean, dir: "asc" | "desc"): "ascending" | "descending" | "none" {
  return active ? (dir === "asc" ? "ascending" : "descending") : "none";
}

export function TenderTable({ rows, total, filters }: { rows: TenderRow[]; total: number; filters: TenderFilters }) {
  if (total === 0) {
    return (
      <div className="rounded-card border border-line bg-surface p-8 text-center">
        <h2 className="text-lg font-semibold">No tenders yet</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-2">
          Import public tender notices to start. You can also load the synthetic examples with{" "}
          <code className="rounded bg-line-soft px-1">npm run db:seed</code>.
        </p>
        <Link
          href="/import"
          className="mt-4 inline-block rounded-[4px] bg-teal-deep px-4 py-2 text-sm font-semibold text-white hover:bg-ink"
        >
          Import public tenders
        </Link>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-card border border-line bg-surface p-8 text-center">
        <h2 className="text-lg font-semibold">No tenders match these filters</h2>
        <p className="mt-1 text-sm text-ink-2">Try a wider search or remove a filter.</p>
        {hasActiveFilters(filters) ? (
          <Link href="/" className="mt-4 inline-block font-semibold text-teal-deep underline">
            Clear all filters
          </Link>
        ) : null}
      </div>
    );
  }

  const now = new Date();

  return (
    <div>
      <p className="mb-2 text-sm text-ink-2" role="status">
        Showing {rows.length} of {total} tenders
      </p>
      <div className="relative overflow-x-auto rounded-card border border-line bg-surface">
        <table className="w-full min-w-[860px] border-collapse text-left text-sm">
          <caption className="sr-only">Tenders, with priority, deadline and your review status</caption>
          <thead className="border-b border-line bg-paper text-xs text-ink-2">
            <tr>
              <th scope="col" aria-sort={ariaSort(filters.sort === "priority", filters.dir)} className="px-4 py-2.5">
                <SortHeader label="Priority" column="priority" filters={filters} />
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Tender
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Country
              </th>
              <th scope="col" aria-sort={ariaSort(filters.sort === "deadline", filters.dir)} className="px-4 py-2.5">
                <SortHeader label="Deadline" column="deadline" filters={filters} />
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Possible fit
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Your review
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const days = daysUntil(row.deadline, now);
              const soon = days !== null && days <= 7;
              const closed = isClosed(row.deadline, now);
              return (
                <tr key={row.id} className="relative border-b border-line-soft last:border-b-0 hover:bg-mint/50">
                  <td className="px-4 py-3 align-top">
                    <PriorityPill priority={row.priority} />
                  </td>
                  <td className="max-w-md px-4 py-3 align-top">
                    <Link
                      href={`/tenders/${row.id}`}
                      className="font-semibold text-ink hover:underline after:absolute after:inset-0 after:content-['']"
                    >
                      {row.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-ink-2">{row.buyerName ?? "Buyer not given"}</p>
                    {row.isSynthetic ? (
                      <p className="mt-1">
                        <SyntheticTag />
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-top">
                    {row.buyerCountry ? (
                      <abbr title={countryName(row.buyerCountry)} className="no-underline">
                        {row.buyerCountry}
                      </abbr>
                    ) : (
                      "–"
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 align-top">
                    <span>{formatDate(row.deadline)}</span>
                    {soon && days !== null ? (
                      <span className="block text-xs font-semibold text-orange">{describeDays(days)}</span>
                    ) : closed ? (
                      <span className="block text-xs text-ink-2">Closed</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-top">
                    {fitText(row)}
                    {fitText(row) === "–" ? <span className="sr-only">Not analysed</span> : null}
                  </td>
                  <td className="px-4 py-3 align-top">
                    {row.decision ? (
                      <span className="font-semibold text-teal-deep">{DECISION_LABELS[row.decision]}</span>
                    ) : (
                      <span className="text-ink-2">Open</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
