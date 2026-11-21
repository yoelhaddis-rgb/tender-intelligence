import { isPriority, type Priority } from "./types";

/** Filters for the tender list. They live in the URL so a filtered view can be shared. */
export type TenderFilters = {
  brand: "all" | "martin" | "steinhardt";
  review: "open" | "decided" | "all";
  priority: Priority | "NONE" | "all";
  source: string;
  from: string;
  to: string;
  q: string;
  sort: "priority" | "deadline";
  dir: "asc" | "desc";
};

export const DEFAULT_FILTERS: TenderFilters = {
  brand: "all",
  review: "open",
  priority: "all",
  source: "all",
  from: "",
  to: "",
  q: "",
  sort: "priority",
  dir: "asc",
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[value.length - 1] : value) ?? "";
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: string): string {
  if (!DATE_PATTERN.test(value)) return "";
  return Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? "" : value;
}

/** Read filters from URL search params. Unknown or broken values fall back to the defaults. */
export function parseFilters(params: RawParams): TenderFilters {
  const brand = first(params.brand);
  const review = first(params.review);
  const priority = first(params.priority);
  const source = first(params.source).trim();
  const sort = first(params.sort);
  const dir = first(params.dir);

  return {
    brand: brand === "martin" || brand === "steinhardt" ? brand : "all",
    review: review === "decided" || review === "all" ? review : "open",
    priority: isPriority(priority) ? priority : priority === "NONE" ? "NONE" : "all",
    source: source && /^[A-Z_]{1,20}$/.test(source) ? source : "all",
    from: validDate(first(params.from)),
    to: validDate(first(params.to)),
    q: first(params.q).trim().slice(0, 100),
    sort: sort === "deadline" ? "deadline" : "priority",
    dir: dir === "desc" ? "desc" : "asc",
  };
}

/** Build a query string with only the values that differ from the defaults. */
export function buildQuery(filters: TenderFilters, changes: Partial<TenderFilters> = {}): string {
  const merged = { ...filters, ...changes };
  const params = new URLSearchParams();
  for (const key of Object.keys(DEFAULT_FILTERS) as (keyof TenderFilters)[]) {
    if (merged[key] !== DEFAULT_FILTERS[key]) params.set(key, merged[key]);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function hasActiveFilters(filters: TenderFilters): boolean {
  return (["brand", "review", "priority", "source", "from", "to", "q"] as const).some(
    (key) => filters[key] !== DEFAULT_FILTERS[key],
  );
}
