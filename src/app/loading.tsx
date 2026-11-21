export default function Loading() {
  return (
    <div role="status" aria-live="polite">
      <p className="text-sm text-ink-2">Loading…</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-card border border-line bg-surface" />
        ))}
      </div>
      <div className="mt-6 h-64 rounded-card border border-line bg-surface" aria-hidden="true" />
    </div>
  );
}
