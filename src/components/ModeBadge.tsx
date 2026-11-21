import { connection } from "next/server";

/** Shows whether the app can call an AI service. Read at request time from APP_MODE. */
export async function ModeBadge() {
  await connection();
  const live = process.env.APP_MODE === "live";
  return (
    <div className="rounded-[4px] border border-white/20 px-3 py-2" data-testid="mode-badge">
      <p className="flex items-center gap-2 text-xs font-semibold text-white">
        <span aria-hidden="true" className={`inline-block size-2 rounded-full ${live ? "bg-orange" : "bg-teal"}`} />
        {live ? "Live mode" : "Recorded demo"}
      </p>
      <p className="mt-0.5 text-xs text-white/75">{live ? "AI calls allowed" : "No live AI calls"}</p>
    </div>
  );
}
