"use client";

import { useActionState } from "react";
import { analyzeTenderAction } from "@/lib/ai/actions";

export function AnalyzeTenderForm({ tenderId }: { tenderId: string }) {
  const [message, submit, pending] = useActionState(async () => {
    try {
      const result = await analyzeTenderAction({ tenderId });
      if (!result.ok) return result.error;
      switch (result.outcome.status) {
        case "OK":
          return "Your assessment is ready.";
        case "SKIPPED_EXISTING":
          return "This tender was already checked. No new analysis ran.";
        case "SKIPPED_BUDGET":
          return "There is not enough budget left to analyze this tender.";
        default:
          return "The AI could not give a usable assessment. Please review the notice yourself.";
      }
    } catch {
      return "Could not reach the app. Check your connection and try again.";
    }
  }, "");

  return (
    <form action={submit} className="my-3">
      <button type="submit" disabled={pending}
        className="rounded-[4px] bg-teal-deep px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? "Analyzing…" : "Analyze tender"}
      </button>
      <p role="status" className="mt-1 text-sm">{pending ? "Checking the tender…" : message}</p>
    </form>
  );
}
