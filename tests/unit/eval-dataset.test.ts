import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { classifyNotice, DEFAULT_QUOTAS, selectDataset, type PoolNotice } from "@/lib/evaluation/dataset";
import type { DatasetDefinition } from "@/lib/evaluation/build";

// Small made-up pool for the selection rules (not real notices; only used in this test).
function pool(): PoolNotice[] {
  const out: PoolNotice[] = [];
  for (let i = 0; i < 30; i++) {
    out.push({ publicationNumber: `R-${i}`, title: `Neubau Regenüberlaufbecken ${i}`, text: `Neubau Regenüberlaufbecken mit Drosselschacht. Abwasser ${i}`, cpvCodes: ["45232400"] });
    out.push({ publicationNumber: `I-${i}`, title: `Elektroarbeiten Gebäude ${i}`, text: `Elektroarbeiten im Gebäude ${i}`, cpvCodes: ["45310000"] });
    out.push({ publicationNumber: `A-${i}`, title: `Kanalreinigung ${i}`, text: `Reinigung der Kanalisation ${i}`, cpvCodes: ["90470000"] });
  }
  out.push({ publicationNumber: "V-1", title: "Vakuumpumpensystem", text: "Vakuumpumpensystem für das Labor", cpvCodes: ["42122450"] });
  out.push({ publicationNumber: "T-1", title: "Anmietung von Chemietoiletten", text: "Rahmenvereinbarung Chemietoiletten", cpvCodes: ["24955000"] });
  return out;
}

describe("classifyNotice", () => {
  it("puts notices into the three strata with a reason", () => {
    expect(classifyNotice(pool()[0], CATALOG)).toMatchObject({ stratum: "LIKELY_RELEVANT" });
    expect(classifyNotice(pool()[1], CATALOG)).toMatchObject({ stratum: "CLEARLY_IRRELEVANT_LOOKING" });
    expect(classifyNotice(pool()[2], CATALOG)).toMatchObject({ stratum: "AMBIGUOUS" });
    expect(classifyNotice(pool()[0], CATALOG).reason).toMatch(/Regenüberlaufbecken/);
  });

  it("treats a lone short abbreviation (BMA = fire alarm) as ambiguous", () => {
    const c = classifyNotice({ publicationNumber: "X", title: "Elektro", text: "Errichtung BMA und Elektroinstallation", cpvCodes: ["45310000"] }, CATALOG);
    expect(c.stratum).toBe("AMBIGUOUS");
  });
});

describe("selectDataset", () => {
  it("is deterministic and does not depend on the pool order", () => {
    const a = selectDataset(pool(), CATALOG);
    const b = selectDataset([...pool()].reverse(), CATALOG);
    expect(b.items).toEqual(a.items);
  });

  it("fills the quotas, balances DEV and TEST per stratum and includes CPV noise kinds", () => {
    const { items } = selectDataset(pool(), CATALOG);
    expect(items).toHaveLength(48);
    for (const [stratum, quota] of Object.entries(DEFAULT_QUOTAS)) {
      const rows = items.filter((i) => i.stratum === stratum);
      expect(rows).toHaveLength(quota);
      expect(rows.filter((r) => r.split === "DEV")).toHaveLength(quota / 2);
    }
    const ids = items.map((i) => i.publicationNumber);
    expect(ids).toContain("V-1");
    expect(ids).toContain("T-1");
    expect(new Set(ids).size).toBe(48);
  });

  it("changes with another seed", () => {
    const a = selectDataset(pool(), CATALOG).items.map((i) => i.publicationNumber);
    const b = selectDataset(pool(), CATALOG, { seed: "other" }).items.map((i) => i.publicationNumber);
    expect(b).not.toEqual(a);
  });
});

describe("saved dataset-v1.json", () => {
  const def = JSON.parse(readFileSync("src/fixtures/eval/dataset-v1.json", "utf8")) as DatasetDefinition;
  it("has 48 unique real notices, 24 DEV / 24 TEST, and states its sampling bias", () => {
    expect(def.datasetVersion).toBe("v1");
    expect(def.items).toHaveLength(48);
    expect(new Set(def.items.map((i) => i.publicationNumber)).size).toBe(48);
    expect(def.items.filter((i) => i.split === "DEV")).toHaveLength(24);
    expect(def.items.every((i) => /^\d+-\d{4}$/.test(i.publicationNumber))).toBe(true);
    expect(def.sampling).toMatch(/NOT random/);
    expect(def.biasWarning).toMatch(/3–5%/);
    expect(def.syntheticSanityCheck.sourceIds.every((id) => !def.items.some((i) => i.publicationNumber === id))).toBe(true);
  });
});
