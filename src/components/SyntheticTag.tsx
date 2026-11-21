/** Marks invented demo data. Never remove this from synthetic tenders. */
export function SyntheticTag({ label = "Synthetic example" }: { label?: string }) {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-[4px] border border-dashed border-ink-3 bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">
      {label}
    </span>
  );
}
