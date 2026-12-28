import {
  AnalysisResult,
  BriefDraft,
  ChecklistItem,
  ClientQuestion,
  ExtractedItem,
  PillarStatus,
  RequirementCategory,
  RequirementStatus,
  VagueTerm,
} from "./types";

export interface RawAnalysisItem {
  category?: string;
  point?: string;
  status?: string;
  exact_quote?: string;
  note?: string;
}

export interface RawAnalysisResponse {
  items?: RawAnalysisItem[];
  vague_terms?: { term?: string; reason?: string }[];
  brief?: Partial<BriefDraft>;
  questions?: { priority?: string; question?: string; reason?: string }[];
}

const VALID_CATEGORIES: RequirementCategory[] = [
  "Deliverables",
  "Features",
  "Timeline",
  "Content",
  "Constraints",
  "Responsibilities",
  "Definition of Done",
];

const VAGUE_LEXICON: Record<string, string> = {
  modern: "Subjective visual style — needs reference sites or brand guidelines.",
  simple: "Unclear scope — does this mean fewer pages, fewer features, or minimalist UI?",
  clean: "Subjective design preference — needs concrete visual examples.",
  quickly: "No concrete target date, milestone, or launch deadline.",
  asap: "Urgent wording without an actual calendar deadline.",
  fast: "Undefined timeline — could mean days or weeks.",
  soon: "Open-ended delivery expectation with no firm date.",
  aesthetic: "Subjective look-and-feel — needs mood board or sample links.",
  "user-friendly": "No specific usability or accessibility requirements defined.",
  "mobile friendly": "Needs clarity on mobile breakpoints or mobile-first expectations.",
  bold: "Subjective visual direction without color/typography specs.",
  professional: "General tone word — needs industry or brand references.",
  tight: "Mentions budget constraint without stating an actual budget range.",
  cheap: "Price-sensitive signal without a concrete budget cap.",
  affordable: "Unclear budget range.",
  basic: "Ambiguous feature boundary — needs an explicit in-scope/out-of-scope list.",
  nice: "Subjective quality term without measurable acceptance criteria.",
  etc: "Open-ended list — hides unlisted deliverables or features.",
};

function normalizeForMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[“”"'‘’`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function verifyQuoteInSource(source: string, quote: string): boolean {
  const normSource = normalizeForMatch(source);
  const normQuote = normalizeForMatch(quote);
  if (normQuote.length < 2) return false;
  return normSource.includes(normQuote);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function detectRuleBasedVagueTerms(source: string): VagueTerm[] {
  const found: VagueTerm[] = [];
  for (const [term, reason] of Object.entries(VAGUE_LEXICON)) {
    const pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, "i");
    const match = source.match(pattern);
    if (match) {
      found.push({ term: match[0], reason });
    }
  }
  return found;
}

function sanitizeCategory(raw?: string): RequirementCategory {
  const match = VALID_CATEGORIES.find(
    (c) => c.toLowerCase() === (raw || "").toLowerCase()
  );
  return match || "Features";
}

function sanitizeStatus(raw?: string): RequirementStatus {
  const val = (raw || "").toLowerCase();
  if (val === "confirmed") return "Confirmed";
  if (val === "unclear") return "Unclear";
  return "Missing";
}

function nonEmptyOrTBC(val?: string): string {
  const trimmed = (val || "").trim();
  return trimmed.length > 0 ? trimmed : "To be confirmed";
}

export function verifyAndEnrichAnalysis(
  raw: RawAnalysisResponse,
  originalRequest: string
): AnalysisResult {
  let totalQuoted = 0;
  let verifiedQuotes = 0;
  let downgradedQuotes = 0;

  const items: ExtractedItem[] = (raw.items || [])
    .filter((item) => item.point && item.point.trim().length > 0)
    .map((item, idx) => {
      let status = sanitizeStatus(item.status);
      const category = sanitizeCategory(item.category);
      const rawQuote = (item.exact_quote || "").trim();
      let quoteVerified = false;
      let note = item.note?.trim() || "";

      if (status === "Confirmed" || status === "Unclear") {
        totalQuoted += 1;
        if (verifyQuoteInSource(originalRequest, rawQuote)) {
          quoteVerified = true;
          verifiedQuotes += 1;
        } else {
          downgradedQuotes += 1;
          if (status === "Confirmed") {
            status = "Unclear";
            note =
              "Auto-downgraded: quote could not be verified verbatim in original text.";
          }
        }
      }

      return {
        id: `item-${idx + 1}`,
        category,
        point: item.point!.trim(),
        status,
        exact_quote: quoteVerified ? rawQuote : "",
        quote_verified: quoteVerified,
        note: note || undefined,
      };
    });

  // Merge AI vague terms with deterministic lexicon check
  const ruleVague = detectRuleBasedVagueTerms(originalRequest);
  const vagueMap = new Map<string, VagueTerm>();

  for (const v of ruleVague) {
    vagueMap.set(v.term.toLowerCase(), v);
  }
  for (const v of raw.vague_terms || []) {
    const term = (v.term || "").trim();
    const reason = (v.reason || "").trim();
    if (
      term &&
      verifyQuoteInSource(originalRequest, term) &&
      !vagueMap.has(term.toLowerCase())
    ) {
      vagueMap.set(term.toLowerCase(), {
        term,
        reason: reason || "Ambiguous wording that needs concrete clarification.",
      });
    }
  }
  const vague_terms = Array.from(vagueMap.values());

  // Build strict zero-assumption brief
  const confirmedDeliverables = items
    .filter((i) => i.status === "Confirmed" && i.category === "Deliverables")
    .map((i) => i.point);

  const confirmedFeatures = items
    .filter((i) => i.status === "Confirmed" && i.category === "Features")
    .map((i) => i.point);

  const brief: BriefDraft = {
    project_summary: nonEmptyOrTBC(raw.brief?.project_summary),
    deliverables:
      confirmedDeliverables.length > 0
        ? confirmedDeliverables
        : ["To be confirmed"],
    features:
      confirmedFeatures.length > 0 ? confirmedFeatures : ["To be confirmed"],
    timeline: nonEmptyOrTBC(raw.brief?.timeline),
    content_ownership: nonEmptyOrTBC(raw.brief?.content_ownership),
    definition_of_done: nonEmptyOrTBC(raw.brief?.definition_of_done),
    constraints: nonEmptyOrTBC(raw.brief?.constraints),
  };

  // Build deliverables checklist strictly from verified confirmed items
  const confirmedChecklistSources = items.filter(
    (i) =>
      i.status === "Confirmed" &&
      (i.category === "Deliverables" || i.category === "Features")
  );

  const checklist: ChecklistItem[] =
    confirmedChecklistSources.length > 0
      ? confirmedChecklistSources.map((item, idx) => ({
          id: `chk-${idx + 1}`,
          text: item.point,
          confirmed: true,
          done: false,
        }))
      : [
          {
            id: "chk-1",
            text: "Confirm exact pages and deliverables with client (To be confirmed)",
            confirmed: false,
            done: false,
          },
        ];

  // Prioritized questions
  const questions: ClientQuestion[] = (raw.questions || [])
    .filter((q) => q.question && q.question.trim().length > 0)
    .map((q, idx) => ({
      id: `q-${idx + 1}`,
      priority: q.priority === "High" ? ("High" as const) : ("Medium" as const),
      question: q.question!.trim(),
      reason: (q.reason || "Needed to finalize project scope.").trim(),
    }))
    .sort((a, b) => (a.priority === "High" ? -1 : 1) - (b.priority === "High" ? -1 : 1));

  // 5-Pillar Readiness Breakdown
  const pillarNames: { label: string; category: RequirementCategory }[] = [
    { label: "Deliverables", category: "Deliverables" },
    { label: "Features", category: "Features" },
    { label: "Timeline", category: "Timeline" },
    { label: "Content", category: "Content" },
    { label: "Definition of Done", category: "Definition of Done" },
  ];

  const pillars: PillarStatus[] = pillarNames.map(({ label, category }) => {
    const catItems = items.filter((i) => i.category === category);
    if (catItems.some((i) => i.status === "Confirmed")) {
      return { name: label, status: "Confirmed" };
    }
    if (catItems.some((i) => i.status === "Unclear")) {
      return { name: label, status: "Unclear" };
    }
    return { name: label, status: "Missing" };
  });

  return {
    items,
    vague_terms,
    brief,
    checklist,
    questions,
    pillars,
    verification_summary: {
      total_quoted: totalQuoted,
      verified_quotes: verifiedQuotes,
      downgraded_quotes: downgradedQuotes,
    },
  };
}