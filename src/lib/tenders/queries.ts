import "server-only";
import { englishFor, type English } from "@/lib/translation/english";
import { PROMPT_VERSION } from "@/lib/ai/prompt";
import { db } from "@/lib/db/client";
import type { TenderFilters } from "./filters";
import {
  PRIORITY_ORDER,
  isDecisionValue,
  isPriority,
  parseAssessment,
  parseStringArray,
  type AssessmentOutput,
  type DecisionValue,
  type OpportunityType,
  type Priority,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

export type TenderRow = {
  id: string;
  title: string;
  buyerName: string | null;
  buyerCountry: string | null;
  source: string;
  isSynthetic: boolean;
  deadline: Date | null;
  publicationDate: Date | null;
  /** Latest LLM analysis (AI suggestion). null = not analysed. */
  priority: Priority | null;
  opportunityType: OpportunityType | null;
  suggestedBrand: string | null;
  /** Latest human decision. null = still open. */
  decision: DecisionValue | null;
  cpvCodes: string[];
};

export type DashboardStats = {
  imported: number;
  worthReviewing: number;
  decided: number;
  closingSoon: number;
};

export type Dashboard = {
  rows: TenderRow[];
  stats: DashboardStats;
  /** Distinct sources in the database (for the Source filter). */
  sources: string[];
};

/**
 * Loads every tender with its latest analysis and latest decision, then filters and sorts in code.
 * That is fine for a prototype with hundreds of tenders, and it keeps "latest analysis" logic in one place.
 */
async function loadAllRows(): Promise<TenderRow[]> {
  const tenders = await db.tender.findMany({
    select: {
      id: true,
      title: true,
      buyerName: true,
      buyerCountry: true,
      source: true,
      dataCategory: true,
      deadline: true,
      publicationDate: true,
      cpvCodes: true,
      analyses: {
        where: { method: "LLM", status: "OK" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { priority: true, opportunityType: true, suggestedBrand: true },
      },
      decisions: { orderBy: { createdAt: "desc" }, take: 1, select: { decision: true } },
    },
  });

  return tenders.map((t) => {
    const analysis = t.analyses[0];
    const decision = t.decisions[0]?.decision;
    return {
      id: t.id,
      title: t.title,
      buyerName: t.buyerName,
      buyerCountry: t.buyerCountry,
      source: t.source,
      isSynthetic: t.dataCategory === "SYNTHETIC",
      deadline: t.deadline,
      publicationDate: t.publicationDate,
      priority: isPriority(analysis?.priority) ? analysis.priority : null,
      opportunityType: (analysis?.opportunityType as OpportunityType | null | undefined) ?? null,
      suggestedBrand: analysis?.suggestedBrand ?? null,
      decision: isDecisionValue(decision) ? decision : null,
      cpvCodes: parseStringArray(t.cpvCodes),
    };
  });
}

export function computeStats(rows: TenderRow[], now = new Date()): DashboardStats {
  const limit = now.getTime() + 7 * DAY_MS;
  return {
    imported: rows.length,
    worthReviewing: rows.filter((r) => r.priority === "HIGH" || r.priority === "MEDIUM").length,
    decided: rows.filter((r) => r.decision !== null).length,
    closingSoon: rows.filter((r) => r.deadline && r.deadline.getTime() > now.getTime() && r.deadline.getTime() <= limit)
      .length,
  };
}

function priorityRank(row: TenderRow): number {
  return row.priority ? PRIORITY_ORDER[row.priority] : 99;
}

/** Deadlines first (soonest first), tenders without a deadline last. */
function compareDeadline(a: TenderRow, b: TenderRow, dir: "asc" | "desc"): number {
  const x = a.deadline?.getTime();
  const y = b.deadline?.getTime();
  if (x === undefined && y === undefined) return 0;
  if (x === undefined) return 1;
  if (y === undefined) return -1;
  return dir === "asc" ? x - y : y - x;
}

export function filterAndSort(rows: TenderRow[], filters: TenderFilters): TenderRow[] {
  const needle = filters.q.toLowerCase();
  const from = filters.from ? Date.parse(`${filters.from}T00:00:00Z`) : null;
  const to = filters.to ? Date.parse(`${filters.to}T23:59:59.999Z`) : null;

  const filtered = rows.filter((row) => {
    if (filters.brand === "martin" && row.suggestedBrand !== "Wilo Martin") return false;
    if (filters.brand === "steinhardt" && row.suggestedBrand !== "Wilo Steinhardt") return false;
    if (filters.review === "open" && row.decision !== null) return false;
    if (filters.review === "decided" && row.decision === null) return false;
    if (filters.priority === "NONE" && row.priority !== null) return false;
    if (filters.priority !== "all" && filters.priority !== "NONE" && row.priority !== filters.priority) return false;
    if (filters.source !== "all" && row.source !== filters.source) return false;
    if (from !== null || to !== null) {
      const time = row.deadline?.getTime();
      if (time === undefined) return false;
      if (from !== null && time < from) return false;
      if (to !== null && time > to) return false;
    }
    if (needle) {
      const haystack = [row.title, row.buyerName ?? "", row.cpvCodes.join(" ")].join(" ").toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (filters.sort === "deadline") {
      return compareDeadline(a, b, filters.dir) || priorityRank(a) - priorityRank(b);
    }
    const byPriority = priorityRank(a) - priorityRank(b);
    return (filters.dir === "asc" ? byPriority : -byPriority) || compareDeadline(a, b, "asc");
  });
}

export async function getDashboard(filters: TenderFilters): Promise<Dashboard> {
  const all = await loadAllRows();
  return {
    rows: filterAndSort(all, filters),
    stats: computeStats(all),
    sources: [...new Set(all.map((r) => r.source))].sort(),
  };
}

export type TenderDetail = {
  english: English | null;
  id: string;
  source: string;
  sourceId: string;
  isSynthetic: boolean;
  title: string;
  description: string;
  buyerName: string | null;
  buyerCountry: string | null;
  cpvCodes: string[];
  publicationDate: Date | null;
  deadline: Date | null;
  sourceUrl: string | null;
  contentHash: string;
  analysis: {
    id: string;
    provider: string | null;
    model: string | null;
    promptVersion: string | null;
    createdAt: Date;
    isRecorded: boolean;
    isFixture: boolean;
    /** True when the tender text or analysis version changed. */
    isStale: boolean;
    priority: Priority | null;
    opportunityType: OpportunityType | null;
    output: AssessmentOutput | null;
  } | null;
  decisions: { id: string; decision: DecisionValue; note: string; reviewer: string; createdAt: Date }[];
};

export async function getTenderDetail(id: string): Promise<TenderDetail | null> {
  const tender = await db.tender.findUnique({
    where: { id },
    include: {
      translations: true,
      analyses: { where: { method: "LLM", status: "OK" }, orderBy: { createdAt: "desc" }, take: 1 },
      decisions: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!tender) return null;

  const analysis = tender.analyses[0];
  const output = analysis ? parseAssessment(analysis.output) : null;
  const hasLegacyEvidence = analysis && analysis.provider !== "fixture" && analysis.promptVersion !== PROMPT_VERSION;
  if (output && hasLegacyEvidence) {
    output.matches = output.matches.map((match) => ({ ...match, evidenceVerified: false }));
  }
  return {
    english: englishFor(tender),
    id: tender.id,
    source: tender.source,
    sourceId: tender.sourceId,
    isSynthetic: tender.dataCategory === "SYNTHETIC",
    title: tender.title,
    description: tender.description,
    buyerName: tender.buyerName,
    buyerCountry: tender.buyerCountry,
    cpvCodes: parseStringArray(tender.cpvCodes),
    publicationDate: tender.publicationDate,
    deadline: tender.deadline,
    sourceUrl: tender.sourceUrl,
    contentHash: tender.contentHash,
    analysis: analysis
      ? {
          id: analysis.id,
          provider: analysis.provider,
          model: analysis.model,
          promptVersion: analysis.promptVersion,
          createdAt: analysis.createdAt,
          isRecorded: analysis.isRecorded,
          isFixture: analysis.provider === "fixture",
          isStale: hasLegacyEvidence || analysis.sourceHash !== tender.contentHash,
          priority: isPriority(analysis.priority) ? analysis.priority : null,
          opportunityType: (analysis.opportunityType as OpportunityType | null) ?? null,
          output,
        }
      : null,
    decisions: tender.decisions
      .filter((d) => isDecisionValue(d.decision))
      .map((d) => ({
        id: d.id,
        decision: d.decision as DecisionValue,
        note: d.note,
        reviewer: d.reviewer,
        createdAt: d.createdAt,
      })),
  };
}
