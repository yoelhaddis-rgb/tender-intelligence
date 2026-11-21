/**
 * Split a tender text into plain and highlighted pieces for evidence quotes.
 * This works on plain strings only (no HTML), so untrusted text can never inject markup.
 */

export type EvidenceQuote = {
  /** Number shown next to the highlight (1, 2, 3 ...). */
  id: number;
  quote: string;
};

export type EvidenceSegment = {
  text: string;
  /** Quotes that cover this piece of text. Empty = plain text. */
  ids: number[];
  /** Quotes whose highlight ends exactly at the end of this piece (show their number here). */
  endsFor: number[];
};

export type EvidenceSplit = {
  segments: EvidenceSegment[];
  /** Quote ids that were found in the text. */
  foundIds: number[];
};

type Range = { id: number; start: number; end: number };

/**
 * Lower-case the text and collapse every run of whitespace to one space.
 * `map[i]` is the index in the original text of normalised character i.
 */
function normalise(text: string): { value: string; map: number[] } {
  let value = "";
  const map: number[] = [];
  let previousWasSpace = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (/\s/.test(char)) {
      if (!previousWasSpace) {
        value += " ";
        map.push(i);
      }
      previousWasSpace = true;
    } else {
      previousWasSpace = false;
      for (const lower of char.toLowerCase()) {
        value += lower;
        map.push(i);
      }
    }
  }
  return { value, map };
}

function normaliseQuote(quote: string): string {
  return quote.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Find where a quote sits in the text. Exact match first, then ignoring case and whitespace. */
export function findQuote(text: string, quote: string, normalisedText = normalise(text)): [number, number] | null {
  const trimmed = quote.trim();
  if (trimmed.length === 0) return null;

  const exact = text.indexOf(trimmed);
  if (exact !== -1) return [exact, exact + trimmed.length];

  const needle = normaliseQuote(quote);
  if (needle.length === 0) return null;
  const at = normalisedText.value.indexOf(needle);
  if (at === -1) return null;
  const start = normalisedText.map[at];
  const end = normalisedText.map[at + needle.length - 1] + 1;
  return [start, end];
}

export function splitWithEvidence(text: string, quotes: EvidenceQuote[]): EvidenceSplit {
  const normalisedText = normalise(text);
  const ranges: Range[] = [];
  for (const { id, quote } of quotes) {
    const found = findQuote(text, quote, normalisedText);
    if (found) ranges.push({ id, start: found[0], end: found[1] });
  }

  if (ranges.length === 0) {
    return { segments: text.length > 0 ? [{ text, ids: [], endsFor: [] }] : [], foundIds: [] };
  }

  const cuts = new Set<number>([0, text.length]);
  for (const r of ranges) {
    cuts.add(r.start);
    cuts.add(r.end);
  }
  const points = [...cuts].sort((a, b) => a - b);

  const segments: EvidenceSegment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i];
    const to = points[i + 1];
    if (to <= from) continue;
    const ids = ranges.filter((r) => r.start <= from && r.end >= to).map((r) => r.id);
    const endsFor = ranges.filter((r) => r.end === to).map((r) => r.id);
    const previous = segments[segments.length - 1];
    const sameKind = previous && previous.endsFor.length === 0 && sameIds(previous.ids, ids);
    if (sameKind) {
      previous.text += text.slice(from, to);
      previous.endsFor = endsFor;
    } else {
      segments.push({ text: text.slice(from, to), ids, endsFor });
    }
  }

  return { segments, foundIds: ranges.map((r) => r.id) };
}

function sameIds(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
