export function PagePlaceholder({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-ink-2">{description}</p>
      <div className="mt-6 max-w-xl rounded-card border border-dashed border-ink-3 bg-surface p-5">
        <p className="font-semibold">Coming soon</p>
        <p className="mt-1 text-sm text-ink-2">This screen is not built yet. It is planned for a later step.</p>
      </div>
    </div>
  );
}
