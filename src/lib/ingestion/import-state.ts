import type { ImportSummary, PreviewResult } from "./ted/import";

/** What the import form sends and the page shows. Kept free of server-only code so client components can import it. */
export type ImportFormValues = {
  countries: string[];
  cpvPrefixes: string[];
  daysBack: number;
  maxResults: number;
};

export type ImportFormState = {
  status: "idle" | "preview" | "imported" | "error";
  message?: string;
  /** The settings the last action used. */
  values?: ImportFormValues;
  preview?: PreviewResult;
  result?: ImportSummary;
};

export const PERIOD_OPTIONS = [30, 90, 180] as const;
export const MIN_MAX_NOTICES = 10;
export const MAX_MAX_NOTICES = 250;
export const DEFAULT_MAX_NOTICES = 60;

export const initialImportState: ImportFormState = { status: "idle" };
