import Link from "next/link";
import { getAiConfig } from "@/lib/ai/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings · Tender Intelligence" };

export default function SettingsPage() {
  const { mode, provider, model, maxPerRun, budgetCapEur } = getAiConfig();
  return <article className="report">
    <h1>Settings</h1>
    <section><h2>Active server settings</h2>
      <p>To change these values, edit the named variables in the local server environment and restart the app.</p>
      <dl>{[
        ["Mode", "APP_MODE", mode],
        ["Provider for live calls", "AI_PROVIDER", provider],
        ["Model", "AI_MODEL", model],
        ["Notice limit per run", "AI_MAX_PER_RUN", maxPerRun],
        ["Total budget cap (€)", "AI_BUDGET_CAP_EUR", budgetCapEur],
      ].map(([label, variable, value]) => <div key={variable}>
        <dt>{label}<small>{variable}</small></dt><dd>{value}</dd>
      </div>)}</dl>
      <p>{mode === "recorded" ? "Recorded mode replays saved answers. It makes no live AI calls." : "Live mode allows the server to call the configured provider."}</p>
    </section>
    <Link href="/usage">View usage &amp; costs</Link>
  </article>;
}
