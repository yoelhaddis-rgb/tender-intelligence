import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { buildSuggestions, type SuggestionSource } from "@/lib/evaluation/build";
import { isShortAbbreviation, suggestLabel, SUGGESTION_NOTE } from "@/lib/evaluation/suggest";

describe("suggestLabel (rubric + catalog terms)", () => {
  it("suggests Worth reviewing with the matched words and a snippet", () => {
    const s = suggestLabel({ title: "Kläranlage", text: "Erweiterung der Kläranlage um eine Membranbelebungsanlage mit Ultrafiltration." }, CATALOG);
    expect(s.suggestedLabel).toBe("WORTH_REVIEWING");
    expect(s.evidence.map((e) => e.match)).toContain("Membranbelebungsanlage");
    expect(s.evidence[0].snippet).toContain(s.evidence[0].match);
    expect(s.rationale.startsWith(SUGGESTION_NOTE)).toBe(true);
  });

  it("marks a lone abbreviation as Unsure", () => {
    expect(isShortAbbreviation("BMA")).toBe(true);
    expect(isShortAbbreviation("HydroSlide")).toBe(false);
    const s = suggestLabel({ title: "Elektro", text: "Errichtung einer BMA (Brandmeldeanlage) im Neubau." }, CATALOG);
    expect(s.suggestedLabel).toBe("UNSURE");
  });

  it("suggests Not relevant when only field words appear in a long text, Unsure when the text is short", () => {
    const long = `Kanalreinigung im Kanalnetz der Stadt. ${"Weitere Angaben zur Leistung. ".repeat(20)}`;
    expect(suggestLabel({ title: "x", text: long }, CATALOG).suggestedLabel).toBe("NOT_RELEVANT");
    expect(suggestLabel({ title: "x", text: "Kanalreinigung im Kanalnetz." }, CATALOG).suggestedLabel).toBe("UNSURE");
  });

  it("suggests Not relevant without any word", () => {
    expect(suggestLabel({ title: "Schulmöbel", text: "Lieferung von Schulmöbeln." }, CATALOG).suggestedLabel).toBe("NOT_RELEVANT");
  });
});

describe("independence from the LLM under test", () => {
  const tenders = [
    { id: "t1", title: "HWS Neubau", analysisText: "Neubau einer Hochwasserschutzwand mit Dammbalken.", description: "" },
    { id: "t2", title: "Schule", analysisText: "Sanitärarbeiten in einer Schule.", description: "" },
  ];
  // The fake database throws if anything tries to read the Analysis table.
  function fakeDb(): SuggestionSource {
    const db = {
      tender: { findMany: async () => tenders.map((t) => ({ ...t })) },
    };
    return new Proxy(db, {
      get(target, prop) {
        if (prop === "analysis") throw new Error("Suggestions must not read AI analyses");
        return Reflect.get(target, prop);
      },
    }) as SuggestionSource;
  }

  it("never reads the Analysis table, and AI output changes do not change suggestions", async () => {
    const first = await buildSuggestions(fakeDb(), ["t1", "t2"], CATALOG);
    // Simulate a changed AI analysis: attach very different AI results to the tender objects.
    const withAi = tenders.map((t) => ({ ...t, analyses: [{ priority: t.id === "t1" ? "LOW" : "HIGH", output: "{\"priority\":\"HIGH\"}" }] }));
    const db2 = { tender: { findMany: async () => withAi } } as unknown as SuggestionSource;
    const second = await buildSuggestions(db2, ["t1", "t2"], CATALOG);
    expect([...second.entries()]).toEqual([...first.entries()]);
    expect(first.get("t1")?.suggestedLabel).toBe("WORTH_REVIEWING");
    expect(first.get("t2")?.suggestedLabel).toBe("NOT_RELEVANT");
  });
});
