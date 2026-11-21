/** Product name with a small mark: two teal wave lines above a white line. */
export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true" focusable="false">
        <path d="M3 7c2-3 4-3 6 0s4 3 6 0 4-3 6 0 2 2 4 0" stroke="#009c82" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M3 13c2-3 4-3 6 0s4 3 6 0 4-3 6 0 2 2 4 0" stroke="#009c82" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M3 20h22" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span className="text-[15px] font-semibold leading-tight tracking-tight">Tender Intelligence</span>
    </span>
  );
}
