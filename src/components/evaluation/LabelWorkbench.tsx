"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { saveEvalLabel } from "@/lib/evaluation/actions";
import type { LabelItem } from "@/lib/evaluation/queries";
import { LABEL_NOTE_MAX, LABELER_MAX } from "@/lib/evaluation/schema";
import { termRegex } from "@/lib/matching/keyword";

type Choice = "WORTH_REVIEWING" | "NOT_RELEVANT" | "UNSURE";

const CHOICES: { value: Choice; label: string; key: string; help: string; tone: string; active: string }[] = [
  { value: "WORTH_REVIEWING", label: "Worth reviewing", key: "1", help: "Asks for, or clearly includes, a listed product.", tone: "border-teal-deep text-teal-text", active: "bg-teal-deep text-white border-teal-deep" },
  { value: "NOT_RELEVANT", label: "Not relevant", key: "2", help: "No listed product or component.", tone: "border-ink-2 text-ink", active: "bg-ink text-white border-ink" },
  { value: "UNSURE", label: "Unsure", key: "3", help: "Cannot tell from the notice.", tone: "border-amber-text text-amber-text", active: "bg-amber-text text-white border-amber-text" },
];

const LABEL_WORDS: Record<string, string> = { WORTH_REVIEWING: "Worth reviewing", NOT_RELEVANT: "Not relevant", UNSURE: "Unsure" };
const NAME_KEY = "tender-intelligence.labeler";

/** Split text into plain and highlighted parts, using the same term rule as the matcher. Text pieces only, never HTML. */
function highlight(text: string, terms: string[]): { text: string; hit: boolean }[] {
  const unique = [...new Set(terms.map((t) => t.trim()).filter((t) => t.length > 1))].sort((a, b) => b.length - a.length);
  if (unique.length === 0) return [{ text, hit: false }];
  const re = new RegExp(`(${unique.map((t) => `(?:${termRegex(t).source})`).join("|")})`, "giu");
  // With one capturing group, split() puts the matches at the odd positions.
  return text.split(re).map((part, i) => ({ text: part, hit: i % 2 === 1 })).filter((p) => p.text.length > 0);
}

function isDone(item: LabelItem): boolean {
  return item.label !== null && (item.reviewStatus === "CONFIRMED" || item.reviewStatus === "CHANGED");
}

export function LabelWorkbench({ initialItems }: { initialItems: LabelItem[] }) {
  const [items, setItems] = useState(initialItems);
  const [unlabelledFirst, setUnlabelledFirst] = useState(true);
  const order = useMemo(() => {
    const idx = items.map((_, i) => i);
    return unlabelledFirst ? [...idx.filter((i) => !isDone(items[i])), ...idx.filter((i) => isDone(items[i]))] : idx;
    // Re-order only when the filter changes, not after every save (the card must not jump away).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlabelledFirst, initialItems]);
  const [pos, setPos] = useState(0);
  const current = items[order[pos] ?? 0];
  const [labeler, setLabeler] = useState("Yoel");
  const [note, setNote] = useState(current?.note ?? "");
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const textRef = useRef<HTMLDivElement>(null);

  const done = items.filter(isDone).length;
  const total = items.length;
  const scorable = items.filter((i) => isDone(i) && i.label !== "UNSURE").length;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(NAME_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setLabeler(saved);
    } catch {
      /* storage blocked: keep the default name */
    }
  }, []);

  // Reset per-card state when the card changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNote(current?.note ?? "");
    setExpanded(false);
  }, [current?.tenderId]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = textRef.current;
    if (el) setClamped(el.scrollHeight > el.clientHeight + 2);
  }, [current?.tenderId, expanded]);

  const go = useCallback((delta: number) => {
    setMessage(null);
    setPos((p) => Math.min(Math.max(p + delta, 0), order.length - 1));
  }, [order.length]);

  const save = useCallback((label: Choice) => {
    if (!current || pending) return;
    const name = labeler.trim();
    try {
      window.localStorage.setItem(NAME_KEY, name);
    } catch {
      /* ignore */
    }
    startTransition(async () => {
      const result = await saveEvalLabel({ tenderId: current.tenderId, label, labeler: name, note });
      if (!result.ok) {
        setMessage({ tone: "error", text: result.message });
        return;
      }
      setItems((prev) => prev.map((it) => (it.tenderId === result.saved.tenderId ? { ...it, ...result.saved } : it)));
      setMessage({ tone: "ok", text: `Saved: ${LABEL_WORDS[label]}.` });
      // Move on to the next card that still needs a label.
      const nextPos = order.findIndex((i, p) => p > pos && !isDone(items[i]) && items[i].tenderId !== current.tenderId);
      if (nextPos >= 0) setPos(nextPos);
    });
  }, [current, labeler, note, order, pos, items, pending]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const choice = CHOICES.find((c) => c.key === e.key);
      if (choice) {
        e.preventDefault();
        save(choice.value);
      } else if (e.key === "n") {
        e.preventDefault();
        go(1);
      } else if (e.key === "p") {
        e.preventDefault();
        go(-1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, go]);

  if (!current) return null;
  const parts = highlight(current.text, current.evidence.map((e) => e.term));
  const titleParts = highlight(current.title, current.evidence.map((e) => e.term));
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="grid gap-4">
      <section aria-label="Labelling progress" className="grid gap-2 rounded-[6px] border border-line bg-surface p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold" data-testid="label-progress">{done} of {total} labelled</p>
          <p className="text-xs text-ink-2">{scorable} count in the results · {done - scorable} unsure (left out)</p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-grey-bg" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Labelled notices">
          <div className="h-full bg-teal transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-sm">
          <label className="flex items-center gap-2">
            <span className="font-semibold">Your name</span>
            <input value={labeler} maxLength={LABELER_MAX} onChange={(e) => setLabeler(e.target.value)} className="w-36 rounded-[4px] border border-ink-3 px-2 py-1" />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={unlabelledFirst} onChange={(e) => { setUnlabelledFirst(e.target.checked); setPos(0); }} />
            Unlabelled first
          </label>
          <p className="text-xs text-ink-2">
            Keys: <kbd className="rounded border border-line px-1">1</kbd> worth reviewing · <kbd className="rounded border border-line px-1">2</kbd> not relevant ·{" "}
            <kbd className="rounded border border-line px-1">3</kbd> unsure · <kbd className="rounded border border-line px-1">n</kbd> next · <kbd className="rounded border border-line px-1">p</kbd> previous
          </p>
        </div>
        <nav aria-label="All notices" className="flex flex-wrap gap-1 pt-1">
          {order.map((i, p) => {
            const it = items[i];
            const state = isDone(it) ? (it.label === "UNSURE" ? "bg-amber-bg text-amber-text" : "bg-mint text-teal-text") : "bg-surface text-ink-2";
            return (
              <button key={it.tenderId} type="button" onClick={() => { setMessage(null); setPos(p); }} aria-current={p === pos ? "true" : undefined}
                title={`${it.title}${isDone(it) ? ` · ${LABEL_WORDS[it.label!]}` : " · not labelled"}`}
                className={`h-7 min-w-7 rounded-[4px] border px-1 text-xs tabular-nums ${state} ${p === pos ? "border-ink font-bold" : "border-line"}`}>
                {p + 1}
              </button>
            );
          })}
        </nav>
      </section>

      <article className="grid gap-4 rounded-[6px] border border-line bg-surface p-4 md:p-6" aria-labelledby="notice-title" data-testid="label-card">
        <header className="grid gap-1">
          <p className="text-xs text-ink-2">
            Notice {pos + 1} of {total} · {current.split} split · {current.synthetic ? "Test data (not a real notice)" : `TED ${current.publicationNumber}`}
            {current.sourceUrl ? <> · <a className="text-teal-text underline" href={current.sourceUrl} target="_blank" rel="noreferrer">Open on TED</a></> : null}
          </p>
          <h2 id="notice-title" className="text-lg font-semibold leading-snug">
            {titleParts.map((p, i) => p.hit ? <mark key={i} className="bg-evidence text-inherit">{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>)}
          </h2>
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
            <div><dt className="inline font-semibold text-ink">Buyer: </dt><dd className="inline">{current.buyerName ?? "Not given"}</dd></div>
            <div><dt className="inline font-semibold text-ink">Country: </dt><dd className="inline">{current.buyerCountry ?? "Not given"}</dd></div>
            <div><dt className="inline font-semibold text-ink">CPV: </dt><dd className="inline">{current.cpvCodes.join(", ") || "None"}</dd></div>
          </dl>
        </header>

        <div>
          <div ref={textRef} className={`whitespace-pre-line font-serif text-[15px] leading-7 text-ink ${expanded ? "max-h-[32rem] overflow-y-auto" : "line-clamp-[12]"}`} data-testid="notice-text">
            {parts.map((p, i) => p.hit ? <mark key={i} className="bg-[linear-gradient(transparent_50%,var(--evidence)_50%)] bg-transparent text-inherit">{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>)}
          </div>
          {(clamped || expanded) && (
            <button type="button" className="mt-2 text-sm font-semibold text-teal-text underline" onClick={() => setExpanded((e) => !e)}>
              {expanded ? "Show less" : "Show full text"}
            </button>
          )}
        </div>

        <section aria-label="Assistant suggestion" className="grid gap-2 rounded-[6px] border border-dashed border-ink-3 bg-paper p-3 text-sm">
          <p>
            <span className="font-semibold">Assistant suggestion: {current.suggestedLabel ? LABEL_WORDS[current.suggestedLabel] : "none"}</span>{" "}
            <span className="text-xs text-ink-2">(from words on the capability list, needs your confirmation; not the AI under test)</span>
          </p>
          <p className="text-ink-2">{current.rationale}</p>
          {current.evidence.length > 0 && (
            <ul className="grid gap-1">
              {current.evidence.slice(0, 6).map((e, i) => (
                <li key={i} className="text-xs">
                  <mark className="bg-evidence px-1 text-inherit">{e.match}</mark> → {e.capabilityName} ({e.brand}){e.strength === "weak" ? " · short abbreviation, may mean something else" : ""}
                  <span className="block font-serif text-ink-2">{e.snippet}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="grid gap-3">
          <label className="grid gap-1 text-sm">
            <span className="font-semibold">Note (optional)</span>
            <textarea value={note} maxLength={LABEL_NOTE_MAX} rows={2} onChange={(e) => setNote(e.target.value)}
              placeholder="Why? For example: “works contract includes a Drosselschacht”" className="rounded-[4px] border border-ink-3 px-2 py-1" />
          </label>
          <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Your label">
            {CHOICES.map((c) => {
              const saved = isDone(current) && current.label === c.value;
              const suggested = current.suggestedLabel === c.value;
              return (
                <button key={c.value} type="button" disabled={pending} onClick={() => save(c.value)} aria-pressed={saved}
                  className={`grid min-h-20 gap-0.5 rounded-[6px] border-2 px-4 py-3 text-left disabled:opacity-60 ${saved ? c.active : `bg-surface ${c.tone}`} ${suggested && !saved ? "border-dashed" : ""}`}>
                  <span className="flex items-center justify-between gap-2 text-base font-semibold">
                    {c.label}
                    <kbd className={`rounded border px-1.5 text-xs ${saved ? "border-white/60" : "border-line"}`}>{c.key}</kbd>
                  </span>
                  <span className={`text-xs ${saved ? "text-white/90" : "text-ink-2"}`}>{saved ? "Saved ✓" : suggested ? "Suggested · not saved yet" : c.help}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p role="status" aria-live="polite" className={message?.tone === "error" ? "text-danger" : "text-teal-text"}>
              {pending ? "Saving…" : message?.text ?? (isDone(current) ? `Labelled by ${current.labeler ?? "unknown"}: ${LABEL_WORDS[current.label!]}${current.reviewStatus === "CHANGED" ? " (changed from the suggestion)" : " (same as the suggestion)"}.` : "Not labelled yet.")}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => go(-1)} disabled={pos === 0} className="rounded-[4px] border border-line px-3 py-1.5 disabled:opacity-40">Previous</button>
              <button type="button" onClick={() => go(1)} disabled={pos >= order.length - 1} className="rounded-[4px] border border-line px-3 py-1.5 disabled:opacity-40">Next notice</button>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
