import { afterEach, expect, it, vi } from "vitest";
import { READ_ONLY_MESSAGE, readOnlyDemo } from "@/lib/demo";
import { saveDecision } from "@/lib/review/actions";
import { submitImport } from "@/app/import/actions";
import { db } from "@/lib/db/client";
import { evaluationLabelingEnabled } from "@/lib/evaluation/label-access";
import { localAnalysisEnabled } from "@/lib/ai/local-analysis";
import { headers } from "next/headers";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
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

const demoEnvs = [
  ["VERCEL", "1"],
  ["DEMO_READ_ONLY", "1"],
] as const;

it.each(demoEnvs)("does not save a valid decision when %s=%s", async (name, value) => {
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("DEMO_READ_ONLY", "");
  vi.stubEnv(name, value);
  const form = new FormData();
  form.set("tenderId", "abc");
  form.set("decision", "NOT_RELEVANT");
  form.set("note", "Checked in the demo");
  const state = await saveDecision({ status: "idle", message: "" }, form);
  expect(state).toEqual({ status: "error", message: READ_ONLY_MESSAGE });
  expect(db.reviewDecision.create).not.toHaveBeenCalled();
  expect(db.tender.findUnique).not.toHaveBeenCalled();
});

it.each(demoEnvs)("does not preview or import valid TED settings when %s=%s", async (name, value) => {
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("DEMO_READ_ONLY", "");
  vi.stubEnv(name, value);
  const { previewTedImport, runTedImport } = await import("@/lib/ingestion/ted/import");
  for (const intent of ["preview", "import"]) {
    const form = new FormData();
    form.set("intent", intent);
    form.append("country", "DEU");
    form.append("cpv", "45232");
    form.set("days", "30");
    form.set("max", "10");
    const state = await submitImport({ status: "idle" }, form);
    expect(state.status).toBe("error");
    expect(state.message).toBe(READ_ONLY_MESSAGE);
  }
  expect(previewTedImport).not.toHaveBeenCalled();
  expect(runTedImport).not.toHaveBeenCalled();
});

it.each(demoEnvs)("turns off labelling and recorded analysis when %s=%s", async (name, value) => {
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("DEMO_READ_ONLY", "");
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("APP_MODE", "recorded");
  vi.stubEnv("LOCAL_EVAL_LABELING", "1");
  vi.mocked(headers).mockResolvedValue(new Headers({ host: "localhost:3000" }));
  expect(evaluationLabelingEnabled()).toBe(true);
  expect(await localAnalysisEnabled()).toBe(true);
  vi.stubEnv(name, value);
  expect(evaluationLabelingEnabled()).toBe(false);
  expect(await localAnalysisEnabled()).toBe(false);
});
