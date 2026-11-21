import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("project setup", () => {
  it("keeps secrets out of the example env file", () => {
    const example = readFileSync(".env.example", "utf8");
    expect(example).toMatch(/GEMINI_API_KEY=""/);
    expect(example).toMatch(/OPENAI_API_KEY=""/);
  });
});
