import { describe, expect, it } from "vitest";
import { labelInputSchema, LABEL_NOTE_MAX, reviewStatusFor } from "@/lib/evaluation/schema";

describe("labelInputSchema", () => {
  const ok = { revision: 0, contentHash: "1".repeat(64), tenderId: "abc", datasetVersion: "v1", label: "WORTH_REVIEWING", labeler: " Yoel ", note: " fits " };

  it("accepts a valid label and trims text", () => {
    expect(labelInputSchema.parse(ok)).toEqual({ revision: 0, contentHash: "1".repeat(64), tenderId: "abc", datasetVersion: "v1", label: "WORTH_REVIEWING", labeler: "Yoel", note: "fits" });
    expect(labelInputSchema.parse({ ...ok, note: undefined }).note).toBe("");
  });

  it("rejects unknown labels, empty names, missing ids and long notes", () => {
    expect(labelInputSchema.safeParse({ ...ok, label: "HIGH" }).success).toBe(false);
    expect(labelInputSchema.safeParse({ ...ok, labeler: "   " }).success).toBe(false);
    expect(labelInputSchema.safeParse({ ...ok, tenderId: "" }).success).toBe(false);
    expect(labelInputSchema.safeParse({ ...ok, note: "x".repeat(LABEL_NOTE_MAX + 1) }).success).toBe(false);
    expect(labelInputSchema.safeParse(null).success).toBe(false);
  });

  it("gives plain-English errors", () => {
    const r = labelInputSchema.safeParse({ ...ok, label: "maybe" });
    expect(r.success ? "" : r.error.issues[0].message).toMatch(/Worth reviewing, Not relevant or Unsure/);
  });
});

describe("reviewStatusFor", () => {
  it("is CONFIRMED when the label equals the person's first label, CHANGED otherwise", () => {
    expect(reviewStatusFor("NOT_RELEVANT", "NOT_RELEVANT")).toBe("CONFIRMED");
    expect(reviewStatusFor("WORTH_REVIEWING", "NOT_RELEVANT")).toBe("CHANGED");
    expect(reviewStatusFor("UNSURE", null)).toBe("CONFIRMED");
  });
});
