import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, buildQuery, parseFilters } from "@/lib/tenders/filters";
import { computeStats, filterAndSort, type TenderRow } from "@/lib/tenders/queries";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-11-21T12:00:00Z");

function row(partial: Partial<TenderRow> & { id: string }): TenderRow {
  return {
    title: partial.id,
    buyerName: "Buyer",
    buyerCountry: "DE",
    source: "SYNTHETIC",
    isSynthetic: true,
    deadline: null,
    publicationDate: null,
    priority: null,
    opportunityType: null,
    suggestedBrand: null,
    decision: null,
    cpvCodes: [],
    ...partial,
  };
}

const rows: TenderRow[] = [
  row({ id: "low", priority: "LOW", deadline: new Date(now.getTime() + 2 * DAY) }),
  row({ id: "high-late", priority: "HIGH", suggestedBrand: "Wilo Martin", deadline: new Date(now.getTime() + 20 * DAY) }),
  row({ id: "high-soon", priority: "HIGH", suggestedBrand: "Wilo Steinhardt", deadline: new Date(now.getTime() + 3 * DAY) }),
  row({ id: "none", priority: null, deadline: new Date(now.getTime() + 1 * DAY) }),
  row({ id: "info", priority: "INSUFFICIENT_INFO" }),
  row({ id: "medium", priority: "MEDIUM", suggestedBrand: "Wilo Martin", decision: "NOT_RELEVANT", deadline: new Date(now.getTime() - DAY) }),
];

describe("computeStats", () => {
  it("counts imported, worth reviewing, decided and closing within 7 days", () => {
    expect(computeStats(rows, now)).toEqual({ imported: 6, worthReviewing: 3, decided: 1, closingSoon: 3 });
  });
});

describe("filterAndSort", () => {
  const base = { ...DEFAULT_FILTERS, review: "all" as const };

  it("sorts by priority (high, medium, not enough info, low, none), then deadline", () => {
    expect(filterAndSort(rows, base).map((r) => r.id)).toEqual([
      "high-soon",
      "high-late",
      "medium",
      "info",
      "low",
      "none",
    ]);
  });

  it("sorts by deadline with empty deadlines last", () => {
    const ids = filterAndSort(rows, { ...base, sort: "deadline" }).map((r) => r.id);
    expect(ids).toEqual(["medium", "none", "low", "high-soon", "high-late", "info"]);
  });

  it("filters by brand and keeps only analysed tenders", () => {
    expect(filterAndSort(rows, { ...base, brand: "martin" }).map((r) => r.id)).toEqual(["high-late", "medium"]);
  });

  it("filters by review status", () => {
    expect(filterAndSort(rows, { ...base, review: "open" })).toHaveLength(5);
    expect(filterAndSort(rows, { ...base, review: "decided" }).map((r) => r.id)).toEqual(["medium"]);
  });

  it("filters by priority including 'not analysed'", () => {
    expect(filterAndSort(rows, { ...base, priority: "NONE" }).map((r) => r.id)).toEqual(["none"]);
    expect(filterAndSort(rows, { ...base, priority: "HIGH" })).toHaveLength(2);
  });

  it("searches title, buyer and CPV codes", () => {
    const withCpv = [...rows, row({ id: "x", buyerName: "Waterschap Voorbeeld", cpvCodes: ["90420000"] })];
    expect(filterAndSort(withCpv, { ...base, q: "waterschap" }).map((r) => r.id)).toEqual(["x"]);
    expect(filterAndSort(withCpv, { ...base, q: "9042" }).map((r) => r.id)).toEqual(["x"]);
  });

  it("filters by deadline range (day by day, both ends included)", () => {
    const ids = (from: string, to: string) => filterAndSort(rows, { ...base, from, to }).map((r) => r.id);
    expect(ids("2026-11-22", "2026-11-25")).toEqual(["high-soon", "low", "none"]);
    expect(ids("2026-11-24", "2026-11-24")).toEqual(["high-soon"]);
    expect(ids("2026-12-30", "2026-12-31")).toEqual([]);
  });
});

describe("filter URL params", () => {
  it("falls back to defaults for broken values", () => {
    const parsed = parseFilters({ brand: "evil", review: "??", priority: "x", from: "2026-13-99", sort: "nope" });
    expect(parsed).toEqual(DEFAULT_FILTERS);
  });

  it("round-trips non-default values and omits defaults", () => {
    const parsed = parseFilters({ brand: "martin", review: "all", q: " pump ", sort: "deadline", dir: "desc" });
    expect(parsed).toMatchObject({ brand: "martin", review: "all", q: "pump", sort: "deadline", dir: "desc" });
    expect(buildQuery(parsed)).toBe("?brand=martin&review=all&q=pump&sort=deadline&dir=desc");
    expect(buildQuery(DEFAULT_FILTERS)).toBe("");
  });
});
