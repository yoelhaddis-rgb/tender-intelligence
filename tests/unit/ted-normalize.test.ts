import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_DESCRIPTION_CHARS, NormalizeError, TRUNCATED_MARKER, normalizeNotice, parseTedDate } from "@/lib/ingestion/ted/normalize";
import { tedNoticeSchema, type TedRecord } from "@/lib/ingestion/ted/schema";

const dir = path.join(process.cwd(), "tests", "fixtures", "ted");

function loadFixture(name: string): TedRecord[] {
  const json = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as { response: { notices: unknown[] } };
  return json.response.notices.map((raw) => ({ notice: tedNoticeSchema.parse(raw), raw }));
}

const wwtp = loadFixture("ted-example-1-wwtp-works.json");
const pumps = loadFixture("ted-example-2-pumps.json");
const iteration = loadFixture("ted-example-3-iteration-mode.json");

function make(extra: Record<string, unknown>): TedRecord {
  const raw = { "publication-number": "123456-2026", ...extra };
  return { notice: tedNoticeSchema.parse(raw), raw };
}

describe("normalizeNotice with real TED fixtures", () => {
  it("uses the original-language procedure title and records the language", () => {
    const t = normalizeNotice(wwtp[0]);
    expect(t.title).toBe("Construction de la Station d'épuration de Strée");
    expect(t.language).toBe("fra");
    expect(t.sourceId).toBe("810500-2026");
    expect(t.source).toBe("TED");
  });

  it("builds the notice URL from the documented pattern", () => {
    expect(normalizeNotice(wwtp[0]).sourceUrl).toBe("https://ted.europa.eu/en/notice/-/detail/810500-2026");
  });

  it("takes the buyer and country", () => {
    const t = normalizeNotice(wwtp[1]);
    expect(t.buyerName).toBe("Wasser- und Abwasserverband Holtemme-Bode");
    expect(t.buyerCountry).toBe("DE"); // TED sends DEU; the app uses 2-letter codes
  });

  it("removes duplicate CPV codes but keeps the order", () => {
    const t = normalizeNotice(wwtp[1]);
    expect(t.cpvCodes).toEqual(["45252100"]);
    const many = normalizeNotice(wwtp[2]);
    expect(new Set(many.cpvCodes).size).toBe(many.cpvCodes.length);
    expect(many.cpvCodes[0]).toBe("45252100");
  });

  it("parses dates and takes the earliest lot deadline", () => {
    const t = normalizeNotice(wwtp[2]);
    expect(t.publicationDate?.toISOString()).toBe("2026-11-17T23:00:00.000Z");
    expect(t.deadline?.toISOString()).toBe("2027-01-18T23:00:00.000Z");
  });

  it("keeps deadline and value null when TED gives none", () => {
    const t = normalizeNotice(pumps[0]); // no deadline field in this fixture
    expect(t.deadline).toBeNull();
    expect(t.estimatedValue).toBeNull();
    expect(t.currency).toBeNull();
  });

  it("joins the description and unique lot texts", () => {
    const t = normalizeNotice(pumps[0]);
    expect(t.description).toContain("Raamcontract kleine pompstations");
    expect(t.description).toContain("Perceel 1 - regio West");
    // The procedure description equals the title text; it must appear only once.
    expect(t.description.match(/Raamcontract kleine pompstations/g)).toHaveLength(1);
  });

  it("writes a clear analysis text and a stable hash", () => {
    const t = normalizeNotice(iteration[1]);
    expect(t.analysisText).toMatch(/^Title: Abschluss einer Rahmenvereinbarung/);
    expect(t.analysisText).toContain("Buyer: Bundeswehr-Dienstleistungszentrum Burg (DE)");
    expect(t.analysisText).toContain("CPV codes: 90400000, 24955000");
    expect(t.analysisText).toContain("Description:\n");
    expect(t.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(normalizeNotice(iteration[1]).contentHash).toBe(t.contentHash);
  });

  it("keeps the original record as rawJson", () => {
    const t = normalizeNotice(wwtp[0]);
    expect(JSON.parse(t.rawJson)["publication-number"]).toBe("810500-2026");
    expect(JSON.parse(t.rawJson)["notice-title"]).toBeDefined();
  });
});

describe("normalizeNotice edge cases", () => {
  it("falls back to notice-title: English first, then German, then Dutch", () => {
    const en = normalizeNotice(make({ "notice-title": { nld: "NL titel", deu: "DE Titel", eng: "EN title" } }));
    expect(en.title).toBe("EN title");
    expect(en.language).toBe("eng");
    expect(normalizeNotice(make({ "notice-title": { nld: "NL titel", deu: "DE Titel", fra: "FR titre" } })).title).toBe("DE Titel");
    expect(normalizeNotice(make({ "notice-title": { fra: "FR titre", nld: "NL titel" } })).title).toBe("NL titel");
  });

  it("prefers title-proc over notice-title", () => {
    const t = normalizeNotice(make({ "title-proc": { deu: "Original" }, "notice-title": { eng: "Machine" } }));
    expect(t.title).toBe("Original");
    expect(t.language).toBe("deu");
  });

  it("throws when there is no title at all", () => {
    expect(() => normalizeNotice(make({}))).toThrow(NormalizeError);
  });

  it("caps long descriptions and adds the truncated marker", () => {
    const long = "a".repeat(MAX_DESCRIPTION_CHARS + 500);
    const t = normalizeNotice(make({ "title-proc": { eng: "T" }, "description-proc": { eng: long } }));
    expect(t.descriptionTruncated).toBe(true);
    expect(t.description.endsWith(TRUNCATED_MARKER)).toBe(true);
    expect(t.description.length).toBeLessThanOrEqual(MAX_DESCRIPTION_CHARS + TRUNCATED_MARKER.length + 1);
  });

  it("does not mark short descriptions as truncated", () => {
    const t = normalizeNotice(make({ "title-proc": { eng: "T" }, "description-proc": { eng: "short" } }));
    expect(t.descriptionTruncated).toBe(false);
    expect(t.description).toBe("short");
  });

  it("reads value and currency when present, and drops currency without a value", () => {
    const withValue = normalizeNotice(
      make({ "title-proc": { eng: "T" }, "estimated-value-proc": "1500000.5", "estimated-value-cur-proc": "EUR" }),
    );
    expect(withValue.estimatedValue).toBe(1500000.5);
    expect(withValue.currency).toBe("EUR");
    const noValue = normalizeNotice(make({ "title-proc": { eng: "T" }, "estimated-value-cur-proc": "EUR" }));
    expect(noValue.estimatedValue).toBeNull();
    expect(noValue.currency).toBeNull();
  });

  it("does not add up several lot values", () => {
    const t = normalizeNotice(make({ "title-proc": { eng: "T" }, "estimated-value-lot": ["100", "200"] }));
    expect(t.estimatedValue).toBeNull();
    expect(normalizeNotice(make({ "title-proc": { eng: "T" }, "estimated-value-lot": ["100"] })).estimatedValue).toBe(100);
  });

  it("converts known 3-letter country codes to 2-letter codes and keeps unknown ones", () => {
    expect(normalizeNotice(make({ "title-proc": { eng: "T" }, "buyer-country": ["NLD"] })).buyerCountry).toBe("NL");
    expect(normalizeNotice(make({ "title-proc": { eng: "T" }, "buyer-country": ["XYZ"] })).buyerCountry).toBe("XYZ");
    expect(normalizeNotice(make({ "title-proc": { eng: "T" } })).buyerCountry).toBeNull();
  });

  it("is lenient about odd optional fields", () => {
    const t = normalizeNotice(make({ "title-proc": { eng: "T" }, "buyer-name": 42, "classification-cpv": { a: 1 }, "publication-date": 5 }));
    expect(t.buyerName).toBeNull();
    expect(t.cpvCodes).toEqual([]);
    expect(t.publicationDate).toBeNull();
  });

  it("is strict about the publication number", () => {
    expect(tedNoticeSchema.safeParse({ "title-proc": { eng: "T" } }).success).toBe(false);
    expect(tedNoticeSchema.safeParse({ "publication-number": "abc" }).success).toBe(false);
  });
});

describe("parseTedDate", () => {
  it("handles offsets, Z and plain dates, and rejects nonsense", () => {
    expect(parseTedDate("2026-12-22+01:00")?.toISOString()).toBe("2026-12-21T23:00:00.000Z");
    expect(parseTedDate("2026-07-01+02:00")?.toISOString()).toBe("2026-06-30T22:00:00.000Z");
    expect(parseTedDate("2026-12-22Z")?.toISOString()).toBe("2026-12-22T00:00:00.000Z");
    expect(parseTedDate("2026-12-22")?.toISOString()).toBe("2026-12-22T00:00:00.000Z");
    expect(parseTedDate("2026-02-30")).toBeNull();
    expect(parseTedDate("tomorrow")).toBeNull();
    expect(parseTedDate(null)).toBeNull();
  });
});
