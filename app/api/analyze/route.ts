import { NextResponse } from "next/server";
import { RawAnalysisResponse, verifyAndEnrichAnalysis } from "@/lib/verifier";

const SYSTEM_PROMPT = `You are BriefReady, a strict project brief auditor for freelancers and small teams.

Your job is to inspect ONE pasted client project request and separate confirmed facts from unclear wording and missing decisions.

STRICT RULES:
1. ZERO ASSUMPTIONS: Never invent pages, features, deadlines, tech stacks, budgets, or content ownership.
2. VERBATIM QUOTES: For every item labeled "Confirmed" or "Unclear", set "exact_quote" to an EXACT, unaltered substring copied directly from the client message. For "Missing" items, set "exact_quote" to "".
3. CHECK ALL 5 CORE PILLARS: Always inspect Deliverables (pages/outputs), Features (functionality), Timeline (deadlines/dates), Content (who provides text/photos/branding), and Definition of Done (approval/launch criteria), plus Constraints and Responsibilities if mentioned. Add a "Missing" item for any core pillar not settled by the message.
4. VAGUE TERMS: Flag subjective or ambiguous words/phrases (e.g., "modern", "simple", "ASAP", "quickly", "clean", "tight") using exact substrings from the input.
5. BRIEF DRAFT: Populate the "brief" fields using ONLY explicitly confirmed facts. If a field is NOT explicitly confirmed, write exactly "To be confirmed".
6. CLIENT QUESTIONS: Write 4 to 7 short, polite, prioritized questions ("High" for blockers needed before starting, "Medium" for details to clarify soon).`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          category: {
            type: "STRING",
            enum: [
              "Deliverables",
              "Features",
              "Timeline",
              "Content",
              "Constraints",
              "Responsibilities",
              "Definition of Done",
            ],
          },
          point: { type: "STRING" },
          status: {
            type: "STRING",
            enum: ["Confirmed", "Unclear", "Missing"],
          },
          exact_quote: { type: "STRING" },
          note: { type: "STRING" },
        },
        required: ["category", "point", "status", "exact_quote"],
      },
    },
    vague_terms: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          term: { type: "STRING" },
          reason: { type: "STRING" },
        },
        required: ["term", "reason"],
      },
    },
    brief: {
      type: "OBJECT",
      properties: {
        project_summary: { type: "STRING" },
        timeline: { type: "STRING" },
        content_ownership: { type: "STRING" },
        definition_of_done: { type: "STRING" },
        constraints: { type: "STRING" },
      },
      required: [
        "project_summary",
        "timeline",
        "content_ownership",
        "definition_of_done",
        "constraints",
      ],
    },
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          priority: { type: "STRING", enum: ["High", "Medium"] },
          question: { type: "STRING" },
          reason: { type: "STRING" },
        },
        required: ["priority", "question", "reason"],
      },
    },
  },
  required: ["items", "vague_terms", "brief", "questions"],
};

const MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
];

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { requestText?: string };
    const requestText = (body.requestText || "").trim();

    if (!requestText) {
      return NextResponse.json(
        { error: "Please paste a project request before analyzing." },
        { status: 400 }
      );
    }

    if (requestText.length > 10000) {
      return NextResponse.json(
        { error: "Request is too long. Please keep it under 10,000 characters." },
        { status: 400 }
      );
    }

    const apiKey = (process.env.GEMINI_API_KEY || "")
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!apiKey || apiKey === "paste_your_copied_key_here") {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is missing. Add your real key in .env.local and restart npm run dev.",
        },
        { status: 500 }
      );
    }

    let lastStatus = 500;
    let lastErrorMessage = "Unknown Gemini API error";

    for (const model of MODELS) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;

      const geminiRes = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: "user",
              parts: [
                { text: `CLIENT PROJECT REQUEST:\n"""\n${requestText}\n"""` },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
      });

      if (geminiRes.ok) {
        const data = (await geminiRes.json()) as {
          candidates?: {
            content?: { parts?: { text?: string }[] };
          }[];
        };

        const rawJsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawJsonText) {
          lastStatus = 502;
          lastErrorMessage = `Model ${model} returned an empty response.`;
          continue;
        }

        const parsed = JSON.parse(rawJsonText) as RawAnalysisResponse;
        const verifiedResult = verifyAndEnrichAnalysis(parsed, requestText);
        return NextResponse.json(verifiedResult);
      }

      lastStatus = geminiRes.status;
      const errText = await geminiRes.text();
      console.error(`Gemini API error (${model}):`, lastStatus, errText);

      try {
        const errJson = JSON.parse(errText) as { error?: { message?: string } };
        lastErrorMessage = errJson.error?.message || errText;
      } catch {
        lastErrorMessage = errText;
      }

      if (lastStatus === 400 || lastStatus === 403) {
        break;
      }
    }

    return NextResponse.json(
      { error: `Gemini error (${lastStatus}): ${lastErrorMessage}` },
      { status: lastStatus }
    );
  } catch (err) {
    console.error("Analyze route error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Server error: ${err.message}`
            : "Something went wrong while analyzing the request.",
      },
      { status: 500 }
    );
  }
}