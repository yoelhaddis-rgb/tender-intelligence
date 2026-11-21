"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db/client";
import { READ_ONLY_MESSAGE, readOnlyDemo } from "@/lib/demo";
import {
  MAX_MAX_NOTICES,
  MIN_MAX_NOTICES,
  PERIOD_OPTIONS,
  type ImportFormState,
  type ImportFormValues,
} from "@/lib/ingestion/import-state";
import { tedClientOptionsFromEnv } from "@/lib/ingestion/ted/fixture";
import { previewTedImport, runTedImport } from "@/lib/ingestion/ted/import";
import { parseScope, ScopeError } from "@/lib/ingestion/ted/query";

function readValues(formData: FormData): ImportFormValues {
  return {
    countries: formData.getAll("country").map(String),
    cpvPrefixes: formData.getAll("cpv").map(String),
    daysBack: Number(formData.get("days")),
    maxResults: Number(formData.get("max")),
  };
}

/** Preview (fetch and show) or import (fetch and save). Checks every value again on the server. */
export async function submitImport(_previous: ImportFormState, formData: FormData): Promise<ImportFormState> {
  const intent = formData.get("intent") === "import" ? "import" : "preview";
  const values = readValues(formData);
  if (readOnlyDemo()) return { status: "error", values, message: READ_ONLY_MESSAGE };

  if (!(PERIOD_OPTIONS as readonly number[]).includes(values.daysBack)) {
    return { status: "error", values, message: "Pick a period: last 30, 90 or 180 days." };
  }
  if (!Number.isInteger(values.maxResults) || values.maxResults < MIN_MAX_NOTICES || values.maxResults > MAX_MAX_NOTICES) {
    return { status: "error", values, message: `Maximum notices must be a whole number from ${MIN_MAX_NOTICES} to ${MAX_MAX_NOTICES}.` };
  }

  let scope;
  try {
    scope = parseScope({
      countries: values.countries,
      cpvPrefixes: values.cpvPrefixes,
      daysBack: values.daysBack,
      maxResults: values.maxResults,
    });
  } catch (error) {
    return { status: "error", values, message: error instanceof ScopeError ? error.message : "These settings are not valid." };
  }

  const client = tedClientOptionsFromEnv();

  if (intent === "preview") {
    const preview = await previewTedImport(scope, db, { client });
    if (preview.failure) return { status: "error", values, message: preview.message ?? undefined, preview };
    return { status: "preview", values, preview };
  }

  const onlyIds = String(formData.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, MAX_MAX_NOTICES);
  const result = await runTedImport(scope, db, { client, onlyIds: onlyIds.length > 0 ? onlyIds : undefined });
  revalidatePath("/import");
  revalidatePath("/");
  return { status: "imported", values, result };
}
