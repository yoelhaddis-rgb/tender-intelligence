import { TRANSLATION_CALL_KEY_MARKER } from "@/lib/translation/version";
import { db } from "@/lib/db/client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Usage & costs · Tender Intelligence" };

type UsageRow = {
  id: string; date: Date; label: string; status: string;
  inputTokens: number | null; outputTokens: number | null; costEur: number | null;
};

function UsageTable({ title, rows }: { title: string; rows: UsageRow[] }) {
  return <section className="min-w-0"><h2>{title}</h2>
    {!rows.length ? <p>No entries yet.</p> : <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead><tr>{["Time (UTC)", "Run", "Status", "Input tokens", "Output tokens", "Cost (€)"].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <td>{row.date.toISOString().slice(0, 19).replace("T", " ")}</td><td>{row.label}</td><td>{row.status}</td>
        <td>{row.inputTokens ?? "Unknown"}</td><td>{row.outputTokens ?? "Unknown"}</td>
        <td>{row.costEur?.toFixed(6) ?? "Unknown"}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}

export default async function UsagePage() {
  const [calls, analyses, runs] = await Promise.all([
    db.aiCall.findMany({ orderBy: { createdAt: "desc" } }),
    db.analysis.findMany({ where: { method: "LLM" }, orderBy: { createdAt: "desc" }, select: {
      id: true, tenderId: true, provider: true, model: true, createdAt: true, isRecorded: true, status: true,
      inputTokens: true, outputTokens: true, costEur: true,
    } }),
    db.evalRun.findMany({ orderBy: { startedAt: "desc" }, select: {
      id: true, method: true, startedAt: true, finishedAt: true, inputTokens: true, outputTokens: true, costEur: true,
    } }),
  ]);
  const liveRows = calls.map(call => ({
      ...call, translation: call.analysisKey.includes(TRANSLATION_CALL_KEY_MARKER), date: call.createdAt, label: call.model + " · " + call.tenderId,
      status: ({ SETTLED: "Complete", RESERVED: "Pending", FAILED_UNKNOWN_CHARGE: "Charge unknown", FAILED_NO_CHARGE: "Failed without charge" })[call.status] ?? call.status,
      costEur: ["SETTLED", "FAILED_NO_CHARGE"].includes(call.status) ? call.costEur : null,
    }));
  return <article className="report">
    <h1>Usage &amp; costs</h1>
    <p>Live token counts come from the provider. Costs use those counts, the recorded rates and the server’s billing settings. Free calls can have a zero cost. Replaying an answer adds no live usage.</p>
    <p>Saved analyses show the latest result for each notice, model and version. Replay token counts come from the saved answer. Live call details below include individual attempts.</p>
    <UsageTable title="Saved tender analyses" rows={analyses.map(run => ({
      ...run, date: run.createdAt, label: [run.model, run.tenderId].filter(Boolean).join(" · "),
      status: (run.provider === "fixture" ? "Simulated fixture · " : run.isRecorded ? "Replay · " : "Live · ") + run.status,
    }))} />
    <UsageTable title="Live analysis calls" rows={liveRows.filter(row => !row.translation)} />
    <UsageTable title="Live translation calls" rows={liveRows.filter(row => row.translation)} />
    <UsageTable title="Evaluation runs" rows={runs.map(run => ({
      ...run, date: run.startedAt, label: run.method, status: run.finishedAt ? "Finished" : "In progress",
    }))} />
  </article>;
}
