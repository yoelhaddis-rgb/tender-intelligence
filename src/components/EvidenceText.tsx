import { Fragment } from "react";
import type { EvidenceSegment } from "@/lib/tenders/evidence";

/**
 * Shows tender text with evidence quotes highlighted and numbered.
 * Built from plain text pieces (never HTML), so untrusted tender text stays safe.
 */
export function EvidenceText({ segments }: { segments: EvidenceSegment[] }) {
  return (
    <p className="whitespace-pre-line font-serif text-[15px] leading-7 text-ink">
      {segments.map((segment, index) => (
        <Fragment key={index}>
          {segment.ids.length > 0 ? (
            <mark className="bg-[linear-gradient(transparent_55%,var(--evidence)_55%)] bg-transparent text-inherit">
              {segment.text}
            </mark>
          ) : (
            segment.text
          )}
          {segment.endsFor.map((id) => (
            <sup
              key={id}
              aria-label={`Evidence ${id}`}
              className="ml-0.5 inline-block min-w-4 rounded-full bg-teal-deep px-1 text-center font-sans text-[10px] font-bold leading-4 text-white"
            >
              {id}
            </sup>
          ))}
        </Fragment>
      ))}
    </p>
  );
}
