"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { submitImport } from "@/app/import/actions";
import {
  DEFAULT_MAX_NOTICES,
  MAX_MAX_NOTICES,
  MIN_MAX_NOTICES,
  PERIOD_OPTIONS,
  initialImportState,
  type ImportFormValues,
} from "@/lib/ingestion/import-state";
import type { ImportSummary } from "@/lib/ingestion/ted/import";
import { COUNTRY_OPTIONS, CPV_FAMILY_OPTIONS } from "@/lib/ingestion/ted/query";
import { PreviewTable } from "./PreviewTable";

const COUNTRIES = COUNTRY_OPTIONS;
const CPV_FAMILIES = CPV_FAMILY_OPTIONS;

const DEFAULTS: ImportFormValues = {
  countries: COUNTRIES.map((c) => c.code),
  cpvPrefixes: CPV_FAMILIES.map((c) => c.prefix),
  daysBack: 180,
  maxResults: DEFAULT_MAX_NOTICES,
};

const buttonPrimary =
  "h-10 rounded-[4px] bg-teal-deep px-4 text-sm font-semibold text-white hover:bg-ink disabled:cursor-wait disabled:opacity-60";
const buttonSecondary =
  "h-10 rounded-[4px] border border-ink-3 bg-surface px-4 text-sm font-semibold text-ink hover:bg-line-soft disabled:cursor-wait disabled:opacity-60";
const fieldClass = "h-9 rounded-[4px] border border-line bg-surface px-2 text-sm text-ink";

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="rounded-[4px] border border-line bg-surface px-4 py-3">
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs font-semibold text-ink-2">{label}</p>
      {note ? <p className="text-xs text-ink-2">{note}</p> : null}
    </div>
  );
}

function ResultPanel({ result }: { result: ImportSummary }) {
  const failed = result.status === "FAILED";
  const title = failed ? "Import failed" : result.status === "PARTIAL" ? "Import finished, with some problems" : "Import finished";
  return (
    <section
      aria-labelledby="result-title"
      className={`rounded-card border p-5 ${failed ? "border-danger bg-surface" : "border-mint-line bg-mint"}`}
    >
      <h2 id="result-title" className={`text-lg font-semibold ${failed ? "text-danger" : ""}`}>
        {title}
      </h2>
      {result.message ? <p className="mt-1 text-sm">{result.message}</p> : null}
      {!failed || result.fetched > 0 ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-4" role="list" aria-label="Import result">
          <div role="listitem">
            <Stat label="New tenders" value={result.created} />
          </div>
          <div role="listitem">
            <Stat label="Already imported" value={result.duplicates} />
          </div>
          <div role="listitem">
            <Stat label="Updated" value={result.updated} note="text changed at TED" />
          </div>
          <div role="listitem">
            <Stat label="Errors" value={result.errors.length} />
          </div>
        </div>
      ) : null}
      {result.errors.length > 0 ? (
        <details className="mt-3 text-sm" open={failed}>
          <summary className="cursor-pointer font-semibold">Show the errors</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {result.errors.slice(0, 20).map((error, i) => (
              <li key={i}>{error}</li>
            ))}
            {result.errors.length > 20 ? <li>…and {result.errors.length - 20} more.</li> : null}
          </ul>
        </details>
      ) : null}
      {!failed ? (
        <p className="mt-3 text-sm">
          <Link href="/" className="font-semibold text-teal-deep underline">
            Go to the tenders list
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export function ImportForm() {
  const [state, formAction, pending] = useActionState(submitImport, initialImportState);
  const [countries, setCountries] = useState(DEFAULTS.countries);
  const [cpv, setCpv] = useState(DEFAULTS.cpvPrefixes);
  const [days, setDays] = useState(DEFAULTS.daysBack);
  const [max, setMax] = useState(DEFAULTS.maxResults);

  const preview = state.status === "preview" ? state.preview : undefined;
  const newCount = preview?.items.filter((i) => i.status === "new").length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <form action={formAction} aria-label="Import settings" className="rounded-card border border-line bg-surface p-5">
        <div className="grid gap-6 md:grid-cols-2">
          <fieldset>
            <legend className="text-sm font-semibold">Countries of the buyer</legend>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {COUNTRIES.map((c) => (
                <label key={c.code} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="country"
                    value={c.code}
                    checked={countries.includes(c.code)}
                    onChange={() => setCountries(toggle(countries, c.code))}
                    className="size-4 accent-teal-deep"
                  />
                  {c.label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold">Topics (CPV families)</legend>
            <div className="mt-2 grid gap-1.5">
              {CPV_FAMILIES.map((f) => (
                <label key={f.prefix} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="cpv"
                    value={f.prefix}
                    checked={cpv.includes(f.prefix)}
                    onChange={() => setCpv(toggle(cpv, f.prefix))}
                    className="size-4 accent-teal-deep"
                  />
                  <span>
                    {f.label} <span className="text-ink-2">({f.prefix})</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <label htmlFor="import-days" className="mb-1 block text-xs font-semibold text-ink-2">
              Published in the last
            </label>
            <select id="import-days" name="days" value={days} onChange={(e) => setDays(Number(e.target.value))} className={fieldClass}>
              {PERIOD_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="import-max" className="mb-1 block text-xs font-semibold text-ink-2">
              Maximum notices ({MIN_MAX_NOTICES} to {MAX_MAX_NOTICES})
            </label>
            <input
              id="import-max"
              name="max"
              type="number"
              min={MIN_MAX_NOTICES}
              max={MAX_MAX_NOTICES}
              step={1}
              value={max}
              onChange={(e) => setMax(Number(e.target.value))}
              className={`${fieldClass} w-28`}
            />
          </div>
          <button type="submit" name="intent" value="preview" disabled={pending} className={buttonSecondary}>
            Preview
          </button>
        </div>
        <p className="mt-3 text-xs text-ink-2">
          Only open contract notices are fetched (no award notices). Preview saves nothing.
        </p>
        <p role="status" className="mt-3 text-sm text-ink-2">
          {pending ? "Asking TED… this can take a few seconds." : ""}
        </p>
      </form>

      {state.status === "error" ? (
        <div role="alert" className="rounded-card border border-danger bg-surface p-5">
          <h2 className="text-lg font-semibold text-danger">This did not work</h2>
          <p className="mt-1 text-sm">{state.message}</p>
        </div>
      ) : null}

      {state.status === "imported" && state.result ? <ResultPanel result={state.result} /> : null}

      {preview ? (
        <section aria-labelledby="preview-title" className="flex flex-col gap-3">
          <div>
            <h2 id="preview-title" className="text-lg font-semibold">
              Preview: {preview.items.length} {preview.items.length === 1 ? "notice" : "notices"}
            </h2>
            <p className="text-sm text-ink-2" role="status">
              {preview.totalInScope !== null
                ? `TED has ${preview.totalInScope} notices for these settings. This list shows the newest ${preview.items.length}. `
                : ""}
              {newCount} new, {preview.items.length - newCount} already imported. Nothing is saved yet.
            </p>
            {preview.message ? <p className="mt-1 text-sm font-semibold text-amber-text">{preview.message}</p> : null}
            {preview.errors.length > 0 ? (
              <p className="mt-1 text-sm text-amber-text">
                {preview.errors.length} {preview.errors.length === 1 ? "notice" : "notices"} could not be read and will be skipped.
              </p>
            ) : null}
          </div>

          {preview.items.length > 0 ? (
            <>
              <PreviewTable items={preview.items} />
              <form action={formAction} aria-label="Import the previewed notices" className="flex flex-wrap items-center gap-4">
                <input type="hidden" name="intent" value="import" />
                <input type="hidden" name="ids" value={preview.items.map((i) => i.sourceId).join(",")} />
                {state.values?.countries.map((c) => <input key={c} type="hidden" name="country" value={c} />)}
                {state.values?.cpvPrefixes.map((c) => <input key={c} type="hidden" name="cpv" value={c} />)}
                <input type="hidden" name="days" value={state.values?.daysBack} />
                <input type="hidden" name="max" value={state.values?.maxResults} />
                <button type="submit" disabled={pending} className={buttonPrimary}>
                  Import these notices
                </button>
                <p className="text-sm text-ink-2">
                  Notices already in your list are not saved twice. Your review decisions are never changed.
                </p>
              </form>
            </>
          ) : (
            <p className="rounded-card border border-line bg-surface p-5 text-sm">
              TED has no notices for these settings. Try more countries, more topics or a longer period.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
