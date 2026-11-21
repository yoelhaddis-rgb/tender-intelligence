import { describe, expect, it } from "vitest";
import { decisionSchema } from "@/lib/review/schema";

const valid = { tenderId: "abc123", decision: "POTENTIALLY_RELEVANT", note: "Looks good." };

describe("decisionSchema", () => {
  it("accepts the three allowed decisions", () => {
    for (const decision of ["POTENTIALLY_RELEVANT", "NEEDS_INVESTIGATION", "NOT_RELEVANT"]) {
      expect(decisionSchema.safeParse({ ...valid, decision }).success).toBe(true);
    }
  });

  it("rejects an unknown or missing decision", () => {
    expect(decisionSchema.safeParse({ ...valid, decision: "MAYBE" }).success).toBe(false);
    expect(decisionSchema.safeParse({ ...valid, decision: null }).success).toBe(false);
    const result = decisionSchema.safeParse({ tenderId: "abc", note: "" });
    expect(result.success).toBe(false);
  });

  it("allows an empty note and trims spaces", () => {
    const result = decisionSchema.safeParse({ ...valid, note: "  hello  " });
    expect(result.success && result.data.note).toBe("hello");
    expect(decisionSchema.safeParse({ ...valid, note: "" }).success).toBe(true);
  });

  it("allows a note of exactly 2000 characters and rejects 2001", () => {
    expect(decisionSchema.safeParse({ ...valid, note: "a".repeat(2000) }).success).toBe(true);
    const tooLong = decisionSchema.safeParse({ ...valid, note: "a".repeat(2001) });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) expect(tooLong.error.issues[0].message).toMatch(/2000/);
  });

  it("requires a tender id", () => {
    expect(decisionSchema.safeParse({ ...valid, tenderId: "  " }).success).toBe(false);
  });
});
