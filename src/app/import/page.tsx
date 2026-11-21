import { ImportForm } from "@/components/import/ImportForm";
import { ImportHistory, type HistoryRow } from "@/components/import/ImportHistory";
import { db } from "@/lib/db/client";

export const metadata = { title: "Import tenders · Tender Intelligence" };
export const dynamic = "force-dynamic";

function countErrors(json: string): number {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export default async function ImportPage() {
  const batches = await db.importBatch.findMany({ orderBy: { startedAt: "desc" }, take: 5 });
  const history: HistoryRow[] = batches.map((b) => ({
    id: b.id,
    source: b.source,
    startedAt: b.startedAt,
    status: b.status,
    fetched: b.fetched,
    created: b.created,
    duplicates: b.duplicates,
    errorCount: countErrors(b.errors),
  }));

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Import public tenders</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">
          TED (Tenders Electronic Daily) is the EU portal where public buyers publish their tenders. This page fetches
          notices from TED&rsquo;s public search. Only public notices are used. Pick what you want, check the preview,
          then import.
        </p>
      </div>
      <ImportForm />
      <ImportHistory rows={history} />
    </div>
  );
}
