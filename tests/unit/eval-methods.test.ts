import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { cosine, embeddingKey, embeddingText, MAX_EMBED_CHARS } from "@/lib/evaluation/embeddings";
import { catalogEmbeddingText, keywordPrediction, llmPrediction, semanticPrediction, VARIANTS } from "@/lib/evaluation/methods";

describe("method rules", () => {
  it("LLM: HIGH/MEDIUM flagged; INSUFFICIENT_INFO only in the safe variant; missing = no prediction", () => {
    expect(llmPrediction("HIGH", "high-or-medium")).toBe("WORTH_REVIEWING");
    expect(llmPrediction("MEDIUM", "high-or-medium")).toBe("WORTH_REVIEWING");
    expect(llmPrediction("LOW", "high-medium-or-insufficient")).toBe("NOT_RELEVANT");
    expect(llmPrediction("INSUFFICIENT_INFO", "high-or-medium")).toBe("NOT_RELEVANT");
    expect(llmPrediction("INSUFFICIENT_INFO", "high-medium-or-insufficient")).toBe("WORTH_REVIEWING");
    expect(llmPrediction(null, "high-or-medium")).toBeNull();
  });

  it("keyword: capability terms only vs. also field words", () => {
    const fieldOnly = "Reinigung im Kanalnetz und Abwasser";
    expect(keywordPrediction(fieldOnly, CATALOG, "capability-terms").predicted).toBe("NOT_RELEVANT");
    expect(keywordPrediction(fieldOnly, CATALOG, "terms-or-field-words").predicted).toBe("WORTH_REVIEWING");
    expect(keywordPrediction("Einbau eines HydroSlide", CATALOG, "capability-terms").predicted).toBe("WORTH_REVIEWING");
  });

  it("semantic: threshold is inclusive", () => {
    expect(semanticPrediction(0.7, 0.7)).toBe("WORTH_REVIEWING");
    expect(semanticPrediction(0.69, 0.7)).toBe("NOT_RELEVANT");
  });

  it("has exactly one primary variant per family", () => {
    for (const family of ["KEYWORD", "SEMANTIC", "LLM"]) {
      expect(VARIANTS.filter((v) => v.family === family && v.primary)).toHaveLength(1);
    }
  });
});

describe("embedding helpers", () => {
  it("cosine of equal vectors is 1, of orthogonal ones 0", () => {
    expect(cosine([1, 2, 3], [1, 2, 3])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
  });

  it("cache keys depend on the text, and texts are cut to the model limit", () => {
    expect(embeddingKey("a")).not.toBe(embeddingKey("b"));
    expect(embeddingText(`x ${"y".repeat(10_000)}`)).toHaveLength(MAX_EMBED_CHARS);
    expect(catalogEmbeddingText(CATALOG[0])).toContain(CATALOG[0].name);
  });
});
