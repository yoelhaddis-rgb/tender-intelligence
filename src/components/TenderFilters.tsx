import Link from "next/link";
import { buildQuery, hasActiveFilters, type TenderFilters } from "@/lib/tenders/filters";
import { PRIORITIES, PRIORITY_LABELS, SOURCE_LABELS } from "@/lib/tenders/types";

type Option<T extends string> = { value: T; label: string };

const BRAND_OPTIONS: Option<TenderFilters["brand"]>[] = [
  { value: "all", label: "All" },
  { value: "martin", label: "Martin" },
  { value: "steinhardt", label: "Steinhardt" },
];

const REVIEW_OPTIONS: Option<TenderFilters["review"]>[] = [
  { value: "open", label: "To review" },
  { value: "decided", label: "Decided" },
  { value: "all", label: "All" },
];

function Segmented<K extends "brand" | "review">({
  legend,
  name,
  options,
  filters,
}: {
  legend: string;
  name: K;
  options: Option<TenderFilters[K]>[];
  filters: TenderFilters;
}) {
  return (
    <div role="group" aria-label={legend}>
      <p className="mb-1 text-xs font-semibold text-ink-2" aria-hidden="true">
        {legend}
      </p>
      <div className="inline-flex overflow-hidden rounded-[4px] border border-line bg-surface">
        {options.map((option, i) => {
          const selected = filters[name] === option.value;
          return (
            <Link
              key={option.value}
              href={`/${buildQuery(filters, { [name]: option.value } as Partial<TenderFilters>)}`}
              aria-current={selected ? "true" : undefined}
              className={`px-3 py-1.5 text-sm ${i > 0 ? "border-l border-line" : ""} ${
                selected ? "bg-ink font-semibold text-white" : "text-ink hover:bg-line-soft"
              }`}
            >
              {option.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

const fieldClass =
  "h-9 w-full rounded-[4px] border border-line bg-surface px-2 text-sm text-ink focus-visible:outline-offset-0";
const labelClass = "mb-1 block text-xs font-semibold text-ink-2";

/** Filters live in the URL. The form is a plain GET form, so it also works without JavaScript. */
export function TenderFilterBar({ filters, sources }: { filters: TenderFilters; sources: string[] }) {
  return (
    <section aria-label="Filters" className="rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <Segmented legend="Brand" name="brand" options={BRAND_OPTIONS} filters={filters} />
        <Segmented legend="Review" name="review" options={REVIEW_OPTIONS} filters={filters} />
      </div>

      <form method="get" action="/" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <input type="hidden" name="brand" value={filters.brand} />
        <input type="hidden" name="review" value={filters.review} />
        <input type="hidden" name="sort" value={filters.sort} />
        <input type="hidden" name="dir" value={filters.dir} />

        <div className="sm:col-span-2 lg:col-span-2">
          <label htmlFor="filter-q" className={labelClass}>
            Search title, buyer or CPV code
          </label>
          <input id="filter-q" name="q" type="search" defaultValue={filters.q} className={fieldClass} />
        </div>

        <div>
          <label htmlFor="filter-priority" className={labelClass}>
            Priority
          </label>
          <select id="filter-priority" name="priority" defaultValue={filters.priority} className={fieldClass}>
            <option value="all">All priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
            <option value="NONE">Not analysed</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-source" className={labelClass}>
            Source
          </label>
          <select id="filter-source" name="source" defaultValue={filters.source} className={fieldClass}>
            <option value="all">All sources</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABELS[s] ?? s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-from" className={labelClass}>
            Deadline from
          </label>
          <input id="filter-from" name="from" type="date" defaultValue={filters.from} className={fieldClass} />
        </div>

        <div>
          <label htmlFor="filter-to" className={labelClass}>
            Deadline to
          </label>
          <input id="filter-to" name="to" type="date" defaultValue={filters.to} className={fieldClass} />
        </div>

        <div className="flex items-center gap-4 sm:col-span-2 lg:col-span-6">
          <button
            type="submit"
            className="h-9 rounded-[4px] bg-teal-deep px-4 text-sm font-semibold text-white hover:bg-ink"
          >
            Apply filters
          </button>
          {hasActiveFilters(filters) ? (
            <Link href="/" className="text-sm font-semibold text-teal-deep underline">
              Clear all filters
            </Link>
          ) : null}
        </div>
      </form>
    </section>
  );
}
