import { expect, it } from "vitest";
import { normalizeNotice } from "@/lib/ingestion/ted/normalize";
import { englishFor } from "@/lib/translation/english";

const raw = {
  "publication-number": "12345-2026", "title-proc": { deu: "Abwasserpumpen" },
  "notice-title": { eng: "Wastewater pumps" }, "description-proc": { deu: "Zwei Pumpen", eng: "Two pumps" },
};

it("independently verifies TED fields from the matching raw record", () => {
  const t = normalizeNotice(raw);
  expect(englishFor({ ...t, translations: [] })).toEqual({
    title: { text: "Wastewater pumps", source: "TED" }, description: { text: "Two pumps", source: "TED" },
  });
  expect(englishFor({ ...t, sourceId: "999-2026", translations: [] })).toBeNull();
  expect(englishFor({ ...t, contentHash: "changed", translations: [] })).toBeNull();
});

it("falls back for mixed titles, missing lot translations and obsolete cached text", () => {
  const t = normalizeNotice({ ...raw, "notice-title": { eng: "Germany – Pumps – Abwasserpumpen" }, "description-lot": { deu: ["Wartung"] } });
  const cache = { tenderId: "fake", sourceHash: t.contentHash, title: "Wastewater pumps", description: "Two pumps. Maintenance.", model: "fixture" };
  expect(englishFor({ ...t, translations: [{ ...cache, sourceHash: "old" }] })).toBeNull();
  expect(englishFor({ ...t, translations: [cache] })?.title).toEqual({ text: cache.title, source: "machine" });
});

it("does not infer TED lot correspondence from equal language counts", () => {
  const t = normalizeNotice({
    ...raw,
    "description-lot": { deu: ["Los A", "Los B"], eng: ["Lot B", "Lot C"] },
  });
  expect(englishFor({ ...t, translations: [] })?.description).toBeNull();
});
