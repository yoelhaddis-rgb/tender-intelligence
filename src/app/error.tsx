"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-ink-2">The page could not be loaded. Your saved decisions are safe.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-4 rounded-[4px] bg-teal-deep px-4 py-2 text-sm font-semibold text-white"
      >
        Try again
      </button>
    </div>
  );
}
