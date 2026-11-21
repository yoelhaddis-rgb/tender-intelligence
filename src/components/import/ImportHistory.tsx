import { formatDateTime } from "@/lib/tenders/format";

export type HistoryRow = {
  id: string;
  source: string;
  startedAt: Date;
  status: string;
  fetched: number;
  created: number;
  duplicates: number;
  errorCount: number;
};

const STATUS_LABEL: Record<string, string> = {
  DONE: "Done",
  PARTIAL: "Partly done",
  FAILED: "Failed",
  RUNNING: "Running",
};

export function ImportHistory({ rows }: { rows: HistoryRow[] }) {
  return (
    <section aria-labelledby="history-title" className="rounded-card border border-line bg-surface p-5">
      <h2 id="history-title" className="text-lg font-semibold">
        Recent imports
      </h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">No imports yet. Your first import will show up here.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <caption className="sr-only">The last 5 imports</caption>
            <thead className="border-b border-line text-xs text-ink-2">
              <tr>
                <th scope="col" className="py-2 pr-4 font-semibold">When</th>
                <th scope="col" className="py-2 pr-4 font-semibold">Source</th>
                <th scope="col" className="py-2 pr-4 font-semibold">Result</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Fetched</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">New</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Already imported</th>
                <th scope="col" className="py-2 text-right font-semibold">Errors</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-line-soft last:border-b-0">
                  <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(row.startedAt)}</td>
                  <td className="py-2 pr-4">{row.source}</td>
                  <td className={`py-2 pr-4 font-semibold ${row.status === "FAILED" ? "text-danger" : ""}`}>
                    {STATUS_LABEL[row.status] ?? row.status}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">{row.fetched}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{row.created}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{row.duplicates}</td>
                  <td className="py-2 text-right tabular-nums">{row.errorCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
