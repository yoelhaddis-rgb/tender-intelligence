import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { buildCapabilityTerms, DEFAULT_KEYWORD_CONFIG, keywordMatch, termRegex } from "@/lib/matching/keyword";

describe("termRegex", () => {
  it("matches whole words only", () => {
    expect(termRegex("MBR").test("Supply of an MBR plant")).toBe(true);
    expect(termRegex("MBR").test("NUMBRA project")).toBe(false);
  });

  it("handles umlauts at word boundaries", () => {
    expect(termRegex("Abflussregler").test("Einbau eines Abflussreglers.")).toBe(true);
    expect(termRegex("Regenüberlaufbecken").test("Neubau Regenüberlaufbecken RÜB 4")).toBe(true);
    expect(termRegex("Becken").test("Regenüberlaufbecken")).toBe(false);
  });

  it("treats space and hyphen inside a term as equal", () => {
    expect(termRegex("MBR-Anlage").test("Erweiterung der MBR Anlage")).toBe(true);
    expect(termRegex("storm water").test("storm-water outlet")).toBe(true);
  });
});

describe("keywordMatch", () => {
  it("rates a German stormwater tender with a throttle as HIGH", () => {
    const r = keywordMatch("Lieferung und Einbau einer Wirbeldrossel als Drosselorgan im Drosselschacht", CATALOG);
    expect(r.level).toBe("HIGH");
    expect(r.predicted).toBe("WORTH_REVIEWING");
    expect(r.capabilities).toContain("steinhardt-flow-regulation");
  });

  it("keeps generic pressure washing out of the level-measurement hits", () => {
    expect(keywordMatch("Pressure washing of the town hall facade", CATALOG).level).toBe("LOW");
  });

  it("matches Dutch synonyms", () => {
    const r = keywordMatch("Levering van een membraanbioreactor voor de rioolwaterzuivering", CATALOG);
    expect(r.capabilities).toContain("martin-mbr-filter-modules");
    expect(r.predicted).toBe("WORTH_REVIEWING");
  });

  it("gives MEDIUM for domain words only", () => {
    const r = keywordMatch("Maintenance of the sewer network in the old town", CATALOG);
    expect(r.level).toBe("MEDIUM");
    expect(r.capabilities).toHaveLength(0);
    expect(r.domainTerms).toContain("sewer");
  });

  it("predicts NOT_RELEVANT for the swimming-pool decoy, but returns a result (no exclusion)", () => {
    const r = keywordMatch("Cleaning of the swimming pool and checks of the water quality", CATALOG);
    expect(r.level).toBe("LOW");
    expect(r.predicted).toBe("NOT_RELEVANT");
    expect(r.matchedTerms).toEqual([]);
  });

  it("skips excluded terms such as the first name Paul", () => {
    const terms = buildCapabilityTerms(CATALOG).flatMap((c) => c.terms.map((t) => t.term.toLowerCase()));
    expect(terms).not.toContain("paul");
    expect(keywordMatch("Contact person: Paul Meyer", CATALOG).capabilities).toEqual([]);
  });

  it("accepts extra terms from config", () => {
    const config = { ...DEFAULT_KEYWORD_CONFIG, extraTerms: { "steinhardt-flood-protection": ["dijkversterking"] } };
    expect(keywordMatch("Project dijkversterking Noord", CATALOG, config).capabilities).toContain("steinhardt-flood-protection");
  });
});
