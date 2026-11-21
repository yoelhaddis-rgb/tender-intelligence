import { afterEach, expect, it, vi } from "vitest";
import { READ_ONLY_MESSAGE, readOnlyDemo } from "@/lib/demo";
import { saveDecision } from "@/lib/review/actions";
import { submitImport } from "@/app/import/actions";
import { db } from "@/lib/db/client";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/client", () => ({
  db: { tender: { findUnique: vi.fn() }, reviewDecision: { create: vi.fn() } },
}));
vi.mock("@/lib/ingestion/ted/import", () => ({ previewTedImport: vi.fn(), runTedImport: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it.each([
  ["", "", false],
  ["1", "", true],
  ["", "1", true],
])("read-only demo for VERCEL=%s DEMO_READ_ONLY=%s is %s", (vercel, flag, expected) => {
  vi.stubEnv("VERCEL", vercel);
  vi.stubEnv("DEMO_READ_ONLY", flag);
  expect(readOnlyDemo()).toBe(expected);
});

it("does not save a decision in the read-only demo", async () => {
  vi.stubEnv("DEMO_READ_ONLY", "1");
  const form = new FormData();
  form.set("tenderId", "abc");
  form.set("decision", "WORTH_REVIEWING");
  const state = await saveDecision({ status: "idle", message: "" }, form);
  expect(state).toEqual({ status: "error", message: READ_ONLY_MESSAGE });
  expect(db.reviewDecision.create).not.toHaveBeenCalled();
  expect(db.tender.findUnique).not.toHaveBeenCalled();
});

it("does not preview or import from TED in the read-only demo", async () => {
  vi.stubEnv("DEMO_READ_ONLY", "1");
  const { previewTedImport, runTedImport } = await import("@/lib/ingestion/ted/import");
  for (const intent of ["preview", "import"]) {
    const form = new FormData();
    form.set("intent", intent);
    form.set("days", "30");
    form.set("max", "10");
    const state = await submitImport({ status: "idle" }, form);
    expect(state.status).toBe("error");
    expect(state.message).toBe(READ_ONLY_MESSAGE);
  }
  expect(previewTedImport).not.toHaveBeenCalled();
  expect(runTedImport).not.toHaveBeenCalled();
});
