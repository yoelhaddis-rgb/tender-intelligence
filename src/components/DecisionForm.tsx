"use client";

import { useActionState } from "react";
import { saveDecision } from "@/lib/review/actions";
import { NOTE_MAX_LENGTH, initialDecisionState } from "@/lib/review/constants";
import { DECISIONS, DECISION_LABELS, type DecisionValue } from "@/lib/tenders/types";

const SELECTED_STYLE: Record<DecisionValue, string> = {
  POTENTIALLY_RELEVANT: "peer-checked:border-teal-deep peer-checked:bg-teal-deep peer-checked:text-white",
  NEEDS_INVESTIGATION: "peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white",
  NOT_RELEVANT: "peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white",
};

/** Saves a human decision. Works with a plain form post and shows plain-words messages. */
export function DecisionForm({
  tenderId,
  currentDecision,
  currentKey,
}: {
  tenderId: string;
  currentDecision: DecisionValue | null;
  /** Changes when a new decision is saved, so the form shows the new default. */
  currentKey: string;
}) {
  const [state, formAction, pending] = useActionState(saveDecision, initialDecisionState);
  const decisionError = state.fieldErrors?.decision;
  const noteError = state.fieldErrors?.note;

  return (
    <form action={formAction} className="mt-4 space-y-4">
      <input type="hidden" name="tenderId" value={tenderId} />

      <fieldset key={currentKey} aria-describedby={decisionError ? "decision-error" : undefined}>
        <legend className="text-sm font-semibold">Your call on this tender</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {DECISIONS.map((value) => (
            <label key={value} className="group cursor-pointer">
              <input
                type="radio"
                name="decision"
                value={value}
                defaultChecked={currentDecision === value}
                className="peer sr-only"
                required
              />
              <span
                className={`inline-flex items-center gap-1.5 rounded-[4px] border border-ink-3 bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-line-soft peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-deep ${SELECTED_STYLE[value]}`}
              >
                <span aria-hidden="true" className="hidden group-has-[:checked]:inline">
                  ✓
                </span>
                {DECISION_LABELS[value]}
              </span>
            </label>
          ))}
        </div>
        {decisionError ? (
          <p id="decision-error" className="mt-1 text-sm font-semibold text-danger">
            {decisionError}
          </p>
        ) : null}
      </fieldset>

      <div>
        <label htmlFor="decision-note" className="block text-sm font-semibold">
          Note (optional)
        </label>
        <textarea
          id="decision-note"
          name="note"
          rows={3}
          maxLength={NOTE_MAX_LENGTH}
          aria-describedby={noteError ? "note-error note-hint" : "note-hint"}
          className="mt-1 w-full rounded-[4px] border border-line bg-surface p-2 text-sm"
        />
        <p id="note-hint" className="mt-0.5 text-xs text-ink-2">
          Say why you decided this. Maximum {NOTE_MAX_LENGTH} characters.
        </p>
        {noteError ? (
          <p id="note-error" className="mt-1 text-sm font-semibold text-danger">
            {noteError}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-[4px] bg-teal-deep px-5 py-2 text-sm font-semibold text-white hover:bg-ink disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save decision"}
        </button>
        <p
          role="status"
          aria-live="polite"
          className={`text-sm font-semibold ${state.status === "error" ? "text-danger" : "text-teal-deep"}`}
        >
          {state.status === "success" ? <span aria-hidden="true">✓ </span> : null}
          {state.message}
        </p>
      </div>
    </form>
  );
}
