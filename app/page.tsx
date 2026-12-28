"use client";

import React, { useMemo, useState } from "react";
import {
  AnalysisResult,
  BriefDraft,
  ChecklistItem,
  ClientQuestion,
  RequirementStatus,
  SAMPLE_REQUESTS,
} from "@/lib/types";

type ActiveTab = "audit" | "brief" | "questions";

interface HighlightSpan {
  start: number;
  end: number;
  type: "confirmed" | "unclear";
}

function buildHighlightedSegments(
  source: string,
  confirmedQuotes: string[],
  unclearQuotes: string[]
): { text: string; type: "plain" | "confirmed" | "unclear" }[] {
  const lower = source.toLowerCase();
  const spans: HighlightSpan[] = [];

  const addMatches = (quotes: string[], type: "confirmed" | "unclear") => {
    for (const raw of quotes) {
      const q = raw.trim();
      if (q.length < 2) continue;
      const idx = lower.indexOf(q.toLowerCase());
      if (idx !== -1) {
        spans.push({ start: idx, end: idx + q.length, type });
      }
    }
  };

  addMatches(confirmedQuotes, "confirmed");
  addMatches(unclearQuotes, "unclear");

  spans.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));

  const merged: HighlightSpan[] = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start >= cursor) {
      merged.push(s);
      cursor = s.end;
    }
  }

  const segments: { text: string; type: "plain" | "confirmed" | "unclear" }[] = [];
  let pos = 0;
  for (const s of merged) {
    if (s.start > pos) {
      segments.push({ text: source.slice(pos, s.start), type: "plain" });
    }
    segments.push({ text: source.slice(s.start, s.end), type: s.type });
    pos = s.end;
  }
  if (pos < source.length) {
    segments.push({ text: source.slice(pos), type: "plain" });
  }
  return segments;
}

function statusBadgeClass(status: RequirementStatus): string {
  if (status === "Confirmed") {
    return "bg-emerald-100 text-emerald-800 border-emerald-200";
  }
  if (status === "Unclear") {
    return "bg-amber-100 text-amber-800 border-amber-200";
  }
  return "bg-rose-100 text-rose-800 border-rose-200";
}

export default function HomePage() {
  const [requestText, setRequestText] = useState("");
  const [analyzedSource, setAnalyzedSource] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [brief, setBrief] = useState<BriefDraft | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [questions, setQuestions] = useState<ClientQuestion[]>([]);
  const [newChecklistText, setNewChecklistText] = useState("");
  const [newQuestionText, setNewQuestionText] = useState("");
  const [activeTab, setActiveTab] = useState<ActiveTab>("audit");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedType, setCopiedType] = useState<"brief" | "questions" | null>(null);

  async function handleAnalyze() {
    if (!requestText.trim()) {
      setError("Paste a client project request first.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Analysis failed.");
        return;
      }
      const typed = data as AnalysisResult;
      setResult(typed);
      setAnalyzedSource(requestText);
      setBrief(typed.brief);
      setChecklist(typed.checklist);
      setQuestions(typed.questions);
      setActiveTab("audit");
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const highlightedSegments = useMemo(() => {
    if (!result || !analyzedSource) return [];
    const confirmedQuotes = result.items
      .filter((i) => i.status === "Confirmed" && i.quote_verified)
      .map((i) => i.exact_quote);
    const unclearQuotes = [
      ...result.items
        .filter((i) => i.status === "Unclear" && i.quote_verified)
        .map((i) => i.exact_quote),
      ...result.vague_terms.map((v) => v.term),
    ];
    return buildHighlightedSegments(analyzedSource, confirmedQuotes, unclearQuotes);
  }, [result, analyzedSource]);

  function copyToClipboard(text: string, type: "brief" | "questions") {
    navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2000);
  }

  function handleCopyBrief() {
    if (!brief) return;
    const checklistLines = checklist
      .map((c) => `- [${c.done ? "x" : " "}] ${c.text}`)
      .join("\n");
    const output = [
      "PROJECT BRIEF (DRAFT)",
      "=====================",
      `Project Summary: ${brief.project_summary}`,
      `Timeline / Deadline: ${brief.timeline}`,
      `Content Ownership: ${brief.content_ownership}`,
      `Definition of Done: ${brief.definition_of_done}`,
      `Constraints / Budget: ${brief.constraints}`,
      "",
      "DELIVERABLES CHECKLIST",
      checklistLines,
    ].join("\n");
    copyToClipboard(output, "brief");
  }

  function handleCopyQuestions() {
    if (questions.length === 0) return;
    const high = questions.filter((q) => q.priority === "High");
    const medium = questions.filter((q) => q.priority === "Medium");
    const lines: string[] = [
      "Hi! Thanks for sharing the project details. Before we begin, could you clarify a few quick points so we are 100% aligned?",
      "",
    ];
    if (high.length > 0) {
      lines.push("Must confirm before starting:");
      high.forEach((q, i) => lines.push(`${i + 1}. ${q.question}`));
      lines.push("");
    }
    if (medium.length > 0) {
      lines.push("Helpful details to finalize:");
      medium.forEach((q, i) => lines.push(`${i + 1}. ${q.question}`));
    }
    copyToClipboard(lines.join("\n"), "questions");
  }

  function addChecklistItem() {
    const trimmed = newChecklistText.trim();
    if (!trimmed) return;
    setChecklist((prev) => [
      ...prev,
      { id: `chk-${Date.now()}`, text: trimmed, confirmed: true, done: false },
    ]);
    setNewChecklistText("");
  }

  function addQuestionItem() {
    const trimmed = newQuestionText.trim();
    if (!trimmed) return;
    setQuestions((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}`,
        priority: "High",
        question: trimmed,
        reason: "Added manually",
      },
    ]);
    setNewQuestionText("");
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              BriefReady
            </h1>
            <p className="text-xs text-slate-500">
              Turn vague project requests into quote-verified briefs without guessing.
            </p>
          </div>
          <div className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600">
            Stateless &amp; Private — nothing is saved. Remove passwords before pasting.
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        <section className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">
                1. Paste Client Request
              </h2>
              {requestText && (
                <button
                  type="button"
                  onClick={() => {
                    setRequestText("");
                    setError("");
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="mb-3 flex flex-wrap gap-2">
              <span className="self-center text-xs text-slate-500">Try a sample:</span>
              {SAMPLE_REQUESTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setRequestText(sample.text);
                    setError("");
                  }}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <textarea
              rows={7}
              value={requestText}
              onChange={(e) => setRequestText(e.target.value)}
              placeholder="Paste a client email, WhatsApp message, or Slack note here..."
              className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />

            {error && (
              <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading}
              className="mt-3 w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Auditing Request & Verifying Quotes..." : "Analyze Request"}
            </button>
          </div>

          {result && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-800">
                  Original Request (Quote Grounding)
                </h2>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                    Confirmed
                  </span>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                    Unclear / Vague
                  </span>
                </div>
              </div>
              <div className="whitespace-pre-wrap rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm leading-relaxed text-slate-800">
                {highlightedSegments.map((seg, i) => {
                  if (seg.type === "confirmed") {
                    return (
                      <mark
                        key={i}
                        className="rounded bg-emerald-100 px-0.5 text-emerald-950"
                      >
                        {seg.text}
                      </mark>
                    );
                  }
                  if (seg.type === "unclear") {
                    return (
                      <mark
                        key={i}
                        className="rounded bg-amber-100 px-0.5 text-amber-950"
                      >
                        {seg.text}
                      </mark>
                    );
                  }
                  return <React.Fragment key={i}>{seg.text}</React.Fragment>;
                })}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Quote Verifier: {result.verification_summary.verified_quotes}/
                {result.verification_summary.total_quoted} quotes matched verbatim
                {result.verification_summary.downgraded_quotes > 0
                  ? ` (${result.verification_summary.downgraded_quotes} unverified quote auto-downgraded)`
                  : ""}
                .
              </p>
            </div>
          )}
        </section>

        <section className="lg:col-span-7">
          {!result || !brief ? (
            <div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <h2 className="text-base font-semibold text-slate-800">
                Ready to audit a project request
              </h2>
              <p className="mt-2 max-w-md text-sm text-slate-500">
                Paste any client message on the left (or click a sample button) to
                extract confirmed facts, flag vague terms, edit your deliverables
                brief, and copy client follow-up questions.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Brief Readiness Across 5 Core Pillars
                </h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {result.pillars.map((p) => (
                    <div
                      key={p.name}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center"
                    >
                      <div className="text-xs font-medium text-slate-700">
                        {p.name}
                      </div>
                      <span
                        className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                          p.status
                        )}`}
                      >
                        {p.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => setActiveTab("audit")}
                  className={`border-b-2 px-4 py-2 text-sm font-medium ${
                    activeTab === "audit"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Requirement Audit ({result.items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("brief")}
                  className={`border-b-2 px-4 py-2 text-sm font-medium ${
                    activeTab === "brief"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Editable Brief &amp; Checklist
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("questions")}
                  className={`border-b-2 px-4 py-2 text-sm font-medium ${
                    activeTab === "questions"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Client Questions ({questions.length})
                </button>
              </div>

              {activeTab === "audit" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                    <h3 className="text-sm font-semibold text-amber-900">
                      Flagged Vague Terms ({result.vague_terms.length})
                    </h3>
                    {result.vague_terms.length === 0 ? (
                      <p className="mt-1 text-xs text-amber-800">
                        No subjective buzzwords detected.
                      </p>
                    ) : (
                      <div className="mt-2 space-y-2">
                        {result.vague_terms.map((v, i) => (
                          <div
                            key={i}
                            className="flex flex-wrap items-baseline gap-2 text-xs text-amber-950"
                          >
                            <span className="rounded bg-amber-200 px-2 py-0.5 font-semibold">
                              &quot;{v.term}&quot;
                            </span>
                            <span>{v.reason}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {result.items.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(
                              item.status
                            )}`}
                          >
                            {item.status}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                            {item.category}
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-medium text-slate-900">
                          {item.point}
                        </p>
                        {item.exact_quote && (
                          <blockquote className="mt-2 border-l-2 border-slate-300 pl-3 text-xs italic text-slate-600">
                            &quot;{item.exact_quote}&quot;
                          </blockquote>
                        )}
                        {item.note && (
                          <p className="mt-1.5 text-xs text-amber-700">
                            Note: {item.note}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === "brief" && (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Editable Draft Brief
                      </h3>
                      <p className="text-xs text-slate-500">
                        Only confirmed facts are filled in. Unresolved items stay
                        marked &quot;To be confirmed&quot;.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyBrief}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      {copiedType === "brief" ? "Copied Brief!" : "Copy Brief & Checklist"}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {(
                      [
                        ["Project Summary", "project_summary"],
                        ["Timeline / Deadline", "timeline"],
                        ["Content Ownership", "content_ownership"],
                        ["Definition of Done", "definition_of_done"],
                        ["Constraints / Budget", "constraints"],
                      ] as const
                    ).map(([label, key]) => {
                      const val = brief[key];
                      const isTBC = val.toLowerCase().includes("to be confirmed");
                      return (
                        <div key={key}>
                          <div className="mb-1 flex items-center justify-between">
                            <label className="text-xs font-semibold text-slate-700">
                              {label}
                            </label>
                            {isTBC && (
                              <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                                Needs Confirmation
                              </span>
                            )}
                          </div>
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              setBrief({ ...brief, [key]: e.target.value })
                            }
                            className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none ${
                              isTBC
                                ? "border-rose-200 bg-rose-50/40 text-rose-900"
                                : "border-slate-300 bg-white text-slate-900"
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="border-t border-slate-200 pt-4">
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Deliverables Checklist
                    </h4>
                    <div className="space-y-2">
                      {checklist.map((item) => (
                        <div key={item.id} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={item.done}
                            onChange={(e) =>
                              setChecklist((prev) =>
                                prev.map((c) =>
                                  c.id === item.id
                                    ? { ...c, done: e.target.checked }
                                    : c
                                )
                              )
                            }
                            className="h-4 w-4 rounded border-slate-300"
                          />
                          <input
                            type="text"
                            value={item.text}
                            onChange={(e) =>
                              setChecklist((prev) =>
                                prev.map((c) =>
                                  c.id === item.id
                                    ? { ...c, text: e.target.value }
                                    : c
                                )
                              )
                            }
                            className={`flex-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm ${
                              item.done ? "text-slate-400 line-through" : "text-slate-800"
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setChecklist((prev) =>
                                prev.filter((c) => c.id !== item.id)
                              )
                            }
                            className="text-xs text-rose-600 hover:text-rose-800"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={newChecklistText}
                        onChange={(e) => setNewChecklistText(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && addChecklistItem()}
                        placeholder="Add a confirmed deliverable..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={addChecklistItem}
                        className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "questions" && (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Prioritized Questions for the Client
                      </h3>
                      <p className="text-xs text-slate-500">
                        Edit any question below, then copy and send directly to the
                        client.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyQuestions}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      {copiedType === "questions"
                        ? "Copied Message!"
                        : "Copy Questions for Client"}
                    </button>
                  </div>

                  <div className="space-y-3">
                    {questions.map((q) => (
                      <div
                        key={q.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                      >
                        <div className="mb-1.5 flex items-center justify-between">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              q.priority === "High"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {q.priority} Priority
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setQuestions((prev) =>
                                prev.filter((item) => item.id !== q.id)
                              )
                            }
                            className="text-xs text-rose-600 hover:text-rose-800"
                          >
                            Remove
                          </button>
                        </div>
                        <input
                          type="text"
                          value={q.question}
                          onChange={(e) =>
                            setQuestions((prev) =>
                              prev.map((item) =>
                                item.id === q.id
                                  ? { ...item, question: e.target.value }
                                  : item
                              )
                            )
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          Why it matters: {q.reason}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 border-t border-slate-200 pt-3">
                    <input
                      type="text"
                      value={newQuestionText}
                      onChange={(e) => setNewQuestionText(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addQuestionItem()}
                      placeholder="Add another question for the client..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={addQuestionItem}
                      className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}