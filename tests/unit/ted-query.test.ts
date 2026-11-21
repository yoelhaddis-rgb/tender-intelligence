import { describe, expect, it } from "vitest";
import { buildQuery, defaultScope, parseScope, ScopeError } from "@/lib/ingestion/ted/query";

describe("TED query builder", () => {
  it("builds the documented default query", () => {
    expect(buildQuery()).toBe(
      "buyer-country IN (DEU NLD AUT BEL CHE LUX) AND publication-date>=today(-180) AND " +
        "notice-type IN (cn-standard cn-social cn-desg pin-cfc-standard pin-cfc-social) AND " +
        "(classification-cpv=45232* OR classification-cpv=45252* OR classification-cpv=42122* OR classification-cpv=904* OR classification-cpv=4524*) " +
        "SORT BY publication-date DESC",
    );
  });

  it("has sensible default scope values", () => {
    const scope = defaultScope();
    expect(scope.maxResults).toBe(60);
    expect(scope.daysBack).toBe(180);
    expect(scope.countries).toHaveLength(6);
  });

  it("uses absolute dates instead of the relative window when from/to are given", () => {
    const query = buildQuery({ from: "20260101", to: "20260131" });
    expect(query).toContain("publication-date>=20260101 AND publication-date<=20260131");
    expect(query).not.toContain("today(");
  });

  it("removes duplicate values", () => {
    expect(buildQuery({ countries: ["DEU", "DEU"], cpvPrefixes: ["904", "904"] })).toContain("buyer-country IN (DEU) AND");
  });

  it.each([
    ["a 2-letter country code", { countries: ["DE"] }],
    ["a lower-case country code", { countries: ["deu"] }],
    ["a country code with query syntax", { countries: ["DEU) OR (1=1"] }],
    ["an unknown 3-letter code", { countries: ["XXX"] }],
    ["a CPV prefix with a wildcard", { cpvPrefixes: ["45*"] }],
    ["a CPV prefix with letters", { cpvPrefixes: ["45a"] }],
    ["a CPV prefix with injected syntax", { cpvPrefixes: ["45232* OR buyer-country=RUS"] }],
    ["a 1-digit CPV prefix", { cpvPrefixes: ["4"] }],
    ["a bad date", { from: "2026-01-01" }],
    ["an impossible date", { from: "20260230" }],
    ["from after to", { from: "20260301", to: "20260101" }],
    ["an unknown notice type", { noticeTypes: ["cn-standard OR x"] }],
    ["no countries", { countries: [] }],
    ["more than the hard cap of notices", { maxResults: 501 }],
    ["zero notices", { maxResults: 0 }],
    ["a negative number of days", { daysBack: -1 }],
  ])("rejects %s", (_name, input) => {
    expect(() => buildQuery(input)).toThrow(ScopeError);
  });

  it("accepts the hard cap of 500", () => {
    expect(parseScope({ maxResults: 500 }).maxResults).toBe(500);
  });
});
