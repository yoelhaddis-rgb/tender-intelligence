import { notFound } from "next/navigation";
import { evaluationLabelingEnabled } from "@/lib/evaluation/label-access";
import Link from "next/link";
import { CapabilityCheatSheet } from "@/components/evaluation/CapabilityCheatSheet";
import { LabelWorkbench } from "@/components/evaluation/LabelWorkbench";
import { getLabelingData } from "@/lib/evaluation/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Label the evaluation set · Tender Intelligence" };

export default async function LabelsPage() {
  if (!evaluationLabelingEnabled()) notFound();
  const { items, testData, datasetVersion } = await getLabelingData();
  return (
    <div className="mx-auto grid max-w-[60rem] gap-4">
      <header className="grid gap-2">
        <p className="text-sm"><Link href="/evaluation" className="text-teal-text underline">← Evaluation</Link></p>
        <h1 className="text-2xl font-semibold">Label the evaluation set</h1>
        <p className="text-[15px] leading-relaxed text-ink-2">
          Read each notice and decide: would a Wilo Martin or Wilo Steinhardt sales engineer want to review it? Follow the{" "}
labelling rubric (<code>docs/labelling-rubric.md</code>):
          <strong> Worth reviewing</strong> = the notice asks for, or clearly includes as a component, something on the public capability list (cite the words in your note).
          <strong> Not relevant</strong> = no such item. <strong>Unsure</strong> = you cannot tell from the notice.
        </p>
        <p className="rounded-[6px] border border-mint-line bg-mint px-3 py-2 text-sm">
          The AI result and the keyword result are hidden on this page, so they cannot influence you.{" "}
          <strong>Decide first; the word-based hint appears after you choose.</strong> Your first choice is saved and kept. After that you see a hint
          built only from words on the capability list, and you may change your label. Nothing is saved until you click a button. Scores use your first blind choice. Later changes are counted separately.
        </p>
        {testData && (
          <p className="rounded-[6px] border border-amber-text bg-amber-bg px-3 py-2 text-sm font-semibold text-amber-text">
            Test data (dataset “{datasetVersion}”). These are not real notices and the results are not real results.
          </p>
        )}
        <CapabilityCheatSheet />
      </header>
      {items.length === 0 ? (
        <p className="rounded-[6px] border border-line bg-surface p-4">
          No evaluation dataset yet. Run <code>npm run eval:build-dataset</code> first.
        </p>
      ) : (
        <LabelWorkbench initialItems={items} />
      )}
    </div>
  );
}
