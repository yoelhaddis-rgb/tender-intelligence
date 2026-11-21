import type { Metadata } from "next";
import { provenance } from "@/lib/translation/provenance";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AssessmentPanel } from "@/components/AssessmentPanel";
import { DecisionForm } from "@/components/DecisionForm";
import { DecisionHistory } from "@/components/DecisionHistory";
import { EvidenceText } from "@/components/EvidenceText";
import { PriorityPill } from "@/components/PriorityPill";
import { SyntheticTag } from "@/components/SyntheticTag";
import { splitWithEvidence } from "@/lib/tenders/evidence";
import { countryName, daysUntil, describeDays, formatDate } from "@/lib/tenders/format";
import { getTenderDetail } from "@/lib/tenders/queries";
import { OPPORTUNITY_LABELS, safeHttpUrl } from "@/lib/tenders/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const tender = await getTenderDetail(id);
  return { title: tender ? `${tender.english?.title?.text ?? tender.title} · Tender Intelligence` : "Tender not found" };
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-ink-2">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

export default async function TenderDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ text?: string }> }) {
  const { id } = await params;
  const tender = await getTenderDetail(id);
  if (!tender) notFound();

  const original = (await searchParams).text === "original";
  const view = original ? null : tender.english;
  const output = tender.analysis?.output ?? null;
  const quotes = (output?.matches ?? []).flatMap((match, index) =>
    match.evidenceVerified ? [{ id: index + 1, quote: match.evidenceQuote }] : []
  );
  const split = splitWithEvidence(tender.description, quotes);

  const sourceUrl = safeHttpUrl(tender.sourceUrl);
  const days = daysUntil(tender.deadline);
  const latest = tender.decisions[0] ?? null;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-2">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="font-semibold text-teal-deep underline">
              Tenders
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="max-w-[60ch] truncate">
            {view?.title?.text ?? tender.title}
          </li>
        </ol>
      </nav>

      <header>
        {tender.english && <Link scroll={false} className="text-sm font-semibold text-teal-text underline" href={original ? `/tenders/${id}` : `/tenders/${id}?text=original`}>
          {original ? "Show English" : "Show original text"}
        </Link>}
        <p className="text-xs text-ink-2">Title · {provenance(view?.title ?? null)}</p>
        <h1 className="max-w-4xl text-2xl font-semibold leading-snug">{view?.title?.text ?? tender.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PriorityPill priority={tender.analysis?.priority} />
          {tender.analysis?.opportunityType ? (
            <span className="text-sm text-ink-2">{OPPORTUNITY_LABELS[tender.analysis.opportunityType]}</span>
          ) : null}
          {tender.isSynthetic ? <SyntheticTag /> : null}
        </div>
        <dl className="mt-4 grid gap-x-8 gap-y-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Meta label="Buyer">{tender.buyerName ?? "Not given"}</Meta>
          <Meta label="Country">{tender.buyerCountry ? `${countryName(tender.buyerCountry)} (${tender.buyerCountry})` : "Not given"}</Meta>
          <Meta label="Published">{formatDate(tender.publicationDate)}</Meta>
          <Meta label="Deadline">
            {formatDate(tender.deadline)}
            {days !== null && days <= 7 ? (
              <span className="ml-2 font-semibold text-orange">{describeDays(days)}</span>
            ) : null}
          </Meta>
          <Meta label="CPV codes">{tender.cpvCodes.length > 0 ? tender.cpvCodes.join(", ") : "Not given"}</Meta>
          <Meta label="Source">
            {sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-teal-deep underline"
              >
                Open on TED<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : tender.isSynthetic ? (
              "No link. This is a synthetic example."
            ) : (
              "No link given"
            )}
          </Meta>
        </dl>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="notice-heading" className="rounded-card border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="notice-heading" className="text-lg font-semibold">
              {view?.description ? provenance(view.description) : "Original notice"}
            </h2>
            {tender.isSynthetic ? <SyntheticTag /> : null}
          </div>
          <p className="mt-1 text-xs text-ink-2">
            {view?.description ? "Open the original text to check numbered evidence." : "Highlighted text is the evidence the AI points to. The numbers match the list on the right."}
          </p>
          <div className="mt-4">
            {view?.description ? <p className="whitespace-pre-line font-serif">{view.description.text}</p> : tender.description.trim() ? (
              <EvidenceText segments={split.segments} />
            ) : (
              <p className="text-sm text-ink-2">This notice has no description text.</p>
            )}
          </div>
        </section>

        <AssessmentPanel tenderId={tender.id} analysis={tender.analysis} />
      </div>

      <section aria-labelledby="decision-heading" className="rounded-card border-[1.5px] border-ink bg-surface p-5">
        <h2 id="decision-heading" className="text-lg font-semibold">
          Your decision
        </h2>
        <p className="mt-0.5 text-sm text-ink-2">Stored separately from the AI assessment.</p>
        <DecisionForm tenderId={tender.id} currentDecision={latest?.decision ?? null} currentKey={latest?.id ?? "none"} />
        <DecisionHistory decisions={tender.decisions} />
      </section>
    </div>
  );
}
