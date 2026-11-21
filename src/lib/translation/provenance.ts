import type { English } from "./english";

export function provenance(field: English["title"]) {
  return field?.source === "TED" ? "English (TED)" : field ? "English (machine translation)" : "Original text";
}
