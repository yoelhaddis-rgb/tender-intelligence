import { FunnelCards } from "@/components/FunnelCards";
import { TenderFilterBar } from "@/components/TenderFilters";
import { TenderTable } from "@/components/TenderTable";
import { parseFilters } from "@/lib/tenders/filters";
import { getDashboard } from "@/lib/tenders/queries";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function TendersPage({ searchParams }: { searchParams: SearchParams }) {
  const filters = parseFilters(await searchParams);
  const { rows, stats, sources } = await getDashboard(filters);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Tenders</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">
          Public tender notices from TED (Tenders Electronic Daily, the EU tender portal). The AI suggests which ones
          may fit Wilo Martin or Wilo Steinhardt. You decide.
        </p>
      </div>
      <FunnelCards stats={stats} />
      <TenderFilterBar filters={filters} sources={sources} />
      <TenderTable rows={rows} total={stats.imported} filters={filters} />
    </div>
  );
}
