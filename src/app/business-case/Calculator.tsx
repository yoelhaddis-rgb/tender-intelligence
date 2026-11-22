"use client";

import { useState } from "react";
import { calculate, fields, fieldKeys, scenarios, type Field, type Inputs } from "@/lib/business-case/model";

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

function origin(key: Field, scenario: number) {
  if (key === "volume" && scenario === 1 || key === "relevant") return "Case · project brief";
  if (key === "manual" && scenario === 0) return "Source · KTH quick scan benchmark";
  if (key === "hourly") return "Estimate · loaded hourly cost in the research brief";
  if (key === "glance") return "Estimate · quick title check (KTH: 125–175 notices in 1–2 h)";
  return "Estimate · research scenario";
}

export default function Calculator({ cost, paidEquivalent, model }: { cost: number | null; paidEquivalent: number | null; model: string }) {
  const [scenario, setScenario] = useState(1);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const inputs = {} as Inputs;
  let valid = true;
  for (const key of fieldKeys) {
    const raw = edits[key] ?? String(fields[key].defaults[scenario]);
    inputs[key] = Number(raw);
    if (!raw.trim() || !Number.isFinite(inputs[key]) || inputs[key] < 0 || inputs[key] > fields[key].max) valid = false;
  }
  const result = calculate(inputs, cost);
  valid &&= Object.values(result).every(value => value === null || Number.isFinite(value));
  return <>
    <section><label htmlFor="scenario">Scenario defaults</label>
      <select id="scenario" value={scenario} onChange={event => {
        setScenario(Number(event.target.value)); setEdits({});
      }}>{scenarios.map((name, index) => <option key={name} value={index}>{name}</option>)}</select>
      <div className="report-grid">{fieldKeys.map(key => <div key={key}>
        <label htmlFor={key}>{fields[key].label}</label>
        <input id={key} type="number" min="0" max={Number.isFinite(fields[key].max) ? fields[key].max : undefined}
          step="any" value={edits[key] ?? fields[key].defaults[scenario]} aria-describedby={key + "-source"}
          onChange={event => setEdits({ ...edits, [key]: event.target.value })} />
        <small id={key + "-source"}>{key in edits ? "Estimate · your input" : origin(key, scenario)}</small>
      </div>)}</div>
      <p><strong>AI cost per notice</strong> · {cost === null ? "No complete live cost sample" : "€" + cost.toFixed(6) + " actually charged, from logged usage"} ({model}).</p>
      {paidEquivalent === null ? <p><strong>Paid-tier equivalent</strong> · No complete paid-equivalent sample.</p> : <p><strong>Paid-tier equivalent</strong> · €{paidEquivalent.toFixed(6)} per notice: what the same logged tokens would cost at the published paid price (1 USD taken as 1 EUR). A calculation, not money paid.{valid && <> At the volume and weeks above that is about €{number.format(inputs.volume * inputs.weeks * paidEquivalent)} a year.</>}</p>}
    </section>
    <section aria-live="polite"><h2>Estimated outcome</h2>
      {valid ? <><dl>{[
        ["Relevant notices per week", result.relevantNotices],
        ["Manual screening hours per week", result.manualHours],
        ["Human review hours per week (flagged)", result.reviewHours],
        ["Quick-glance hours per week (not flagged)", result.glanceHours],
        ["Hours released per week", result.hoursReleased],
        ["Annual value of staff time (€)", result.annualValue],
        ["Annual AI cost (€)", result.annualCost],
        ["Annual time value after AI cost (€)", result.afterAiCost],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{typeof value === "number" ? number.format(value) : "Awaiting live usage"}</dd></div>)}</dl>
      {result.hoursReleased < 0 && <p>Reviewing flagged notices takes more time than manual screening in this scenario.</p>}</> :
      <p>Enter a valid non-negative number in each field. Percentages go up to 100 and working weeks up to 52.</p>}
    </section>
    <section><h2>How this is calculated</h2>
      <p>Multiply weekly notices by the relevant share to estimate how many may fit. For workload, multiply weekly notices by screening minutes. Subtract the minutes spent checking flagged notices and the seconds spent glancing at every notice the AI did not flag. The AI never rejects a notice, so a person still sees each one. The result is the hours released.</p>
      <p>Multiply hours released by working weeks and hourly cost to value staff time. Staff can use that time for other work. Payroll stays the same.</p>
      <p>For AI cost, divide all logged charges for this provider and model by the number of distinct notices attempted. Retries count. Multiply by annual notice volume and subtract that cost from the time value. On the free tier this charge is €0; the paid-tier equivalent above shows what the same usage would cost. Development, hosting, maintenance, document handling, security and the time to set up and run a pilot are excluded.</p>
    </section>
  </>;
}
