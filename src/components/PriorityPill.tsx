import type { Priority } from "@/lib/tenders/types";

type Style = { label: string; bars: number; className: string };

const STYLES: Record<Priority, Style> = {
  HIGH: { label: "High", bars: 3, className: "bg-[#D7F0EA] text-[#00695C]" },
  MEDIUM: { label: "Medium", bars: 2, className: "bg-amber-bg text-amber-text" },
  LOW: { label: "Low", bars: 1, className: "bg-grey-bg text-ink-2" },
  INSUFFICIENT_INFO: {
    label: "Not enough info",
    bars: 0,
    className: "border border-dashed border-ink-3 bg-surface text-ink-2",
  },
};

const NOT_ANALYSED: Style = { label: "Not analysed", bars: 0, className: "border border-line bg-surface text-ink-2" };

const BAR_HEIGHTS = [4, 7, 10];

/** Priority pill: a 3-bar fill-level gauge plus the word. The word is always shown (colour is never the only signal). */
export function PriorityPill({ priority }: { priority: Priority | null | undefined }) {
  const style = priority ? STYLES[priority] : NOT_ANALYSED;
  const showGauge = priority !== undefined && priority !== null && priority !== "INSUFFICIENT_INFO";
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${style.className}`}
    >
      {showGauge ? (
        <span aria-hidden="true" className="flex h-[10px] items-end gap-[2px]">
          {BAR_HEIGHTS.map((height, i) => (
            <span
              key={height}
              className={`w-[3px] rounded-[1px] bg-current ${i < style.bars ? "" : "opacity-25"}`}
              style={{ height }}
            />
          ))}
        </span>
      ) : null}
      {style.label}
    </span>
  );
}
