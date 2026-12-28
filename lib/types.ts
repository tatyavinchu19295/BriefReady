  export type RequirementStatus = "Confirmed" | "Unclear" | "Missing";

export type RequirementCategory =
  | "Deliverables"
  | "Features"
  | "Timeline"
  | "Content"
  | "Constraints"
  | "Responsibilities"
  | "Definition of Done";

export interface ExtractedItem {
  id: string;
  category: RequirementCategory;
  point: string;
  status: RequirementStatus;
  exact_quote: string;
  quote_verified: boolean;
  note?: string;
}

export interface VagueTerm {
  term: string;
  reason: string;
}

export interface BriefDraft {
  project_summary: string;
  deliverables: string[];
  features: string[];
  timeline: string;
  content_ownership: string;
  definition_of_done: string;
  constraints: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  confirmed: boolean;
  done: boolean;
}

export interface ClientQuestion {
  id: string;
  priority: "High" | "Medium";
  question: string;
  reason: string;
}

export interface PillarStatus {
  name: string;
  status: RequirementStatus;
}

export interface AnalysisResult {
  items: ExtractedItem[];
  vague_terms: VagueTerm[];
  brief: BriefDraft;
  checklist: ChecklistItem[];
  questions: ClientQuestion[];
  pillars: PillarStatus[];
  verification_summary: {
    total_quoted: number;
    verified_quotes: number;
    downgraded_quotes: number;
  };
}

export const SAMPLE_REQUESTS = [
  {
    label: "Vague 1-Liner",
    text: "Hey, can you build a modern website quickly for my new business? Keep it clean and simple.",
  },
  {
    label: "Messy WhatsApp",
    text: "Hi! We need a site for our bakery in Bandra ASAP. Needs a menu page, photo gallery, and an order form on WhatsApp. Make it look aesthetic and mobile friendly. Let us know when you can start, budget is tight.",
  },
  {
    label: "Incomplete Email",
    text: "Subject: Portfolio Redesign\n\nHi team, we want to refresh our agency website before our conference on March 15. It should include a Home page, Case Studies section, and a Contact form connected to our email. We want something bold and user-friendly. We will send the logo next week.",
  },
];  