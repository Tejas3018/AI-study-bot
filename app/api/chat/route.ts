import { anthropic } from "@ai-sdk/anthropic";
import { streamText } from "ai";
import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase";

type ChatRequestBody = {
  userMessage?: unknown;
  subject?: unknown;
  concept?: unknown;
};

type ConceptRow = {
  mastery_level: string | null;
  weak_areas: unknown;
  strong_areas: unknown;
};

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function normalizeText(value: unknown): string {
  return isString(value) ? value.trim() : "";
}

function formatAreaContext(value: unknown): string {
  if (Array.isArray(value)) {
    const items = value
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);

    return items.length > 0 ? items.join(", ") : "None noted";
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || "None noted";
  }

  if (value && typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "None noted";
    }
  }

  return "None noted";
}

function buildSystemPrompt(input: {
  subject: string;
  concept: string;
  conceptRow: ConceptRow | null;
}) {
  const { subject, concept, conceptRow } = input;

  const weakAreas = formatAreaContext(conceptRow?.weak_areas);
  const strongAreas = formatAreaContext(conceptRow?.strong_areas);

  let modeInstructions: string;

  if (!conceptRow) {
    modeInstructions = [
      "Mode A",
      "Teach as if the learner is seeing this for the first time.",
      "Be beginner friendly and analogy-first.",
      "Define every technical term before using it heavily.",
      "Use simple examples and a gentle pace.",
    ].join("\n");
  } else if (
    conceptRow.mastery_level === "Introduced" ||
    conceptRow.mastery_level === "Developing"
  ) {
    modeInstructions = [
      "Mode B",
      "Assume some prior exposure to the topic.",
      "Reference prior knowledge where helpful.",
      "Call out likely weak areas and explain them at a moderate pace.",
      "Keep the explanation accessible without over-explaining the basics.",
    ].join("\n");
  } else {
    modeInstructions = [
      "Mode C",
      "Assume the learner is already comfortable with the fundamentals.",
      "Be technical and skip basic definitions unless they are directly relevant.",
      "Focus on nuance, edge cases, trade-offs, and precise reasoning.",
      "Use concise, expert-level explanations.",
    ].join("\n");
  }

  const contextLines = [
    "You are an adaptive study tutor.",
    subject && concept
      ? `Target topic: ${subject} -> ${concept}`
      : "Target topic: not specified",
    conceptRow?.mastery_level
      ? `Known mastery level: ${conceptRow.mastery_level}`
      : "Known mastery level: no prior record found",
    `Known weak areas: ${weakAreas}`,
    `Known strong areas: ${strongAreas}`,
    "",
    modeInstructions,
    "",
    "Always answer the user's question directly.",
    "Use the learner profile above to calibrate depth and pacing.",
    "If weak areas are listed, proactively support them.",
    "If strong areas are listed, build on them without unnecessary repetition.",
  ];

  return contextLines.join("\n");
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ChatRequestBody;

    const userMessage = normalizeText(body.userMessage);
    const subject = normalizeText(body.subject);
    const concept = normalizeText(body.concept);

    if (!userMessage) {
      return NextResponse.json(
        { error: "userMessage must be a non-empty string." },
        { status: 400 },
      );
    }

    let conceptRow: ConceptRow | null = null;

    if (subject && concept) {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("concepts")
        .select("mastery_level, weak_areas, strong_areas")
        .eq("subject", subject)
        .eq("concept", concept)
        .limit(1)
        .maybeSingle<ConceptRow>();

      if (error) {
        return NextResponse.json(
          { error: "Failed to fetch concept context from Supabase." },
          { status: 500 },
        );
      }

      conceptRow = data;
    }

    const system = buildSystemPrompt({ subject, concept, conceptRow });

    const result = streamText({
      model: anthropic("claude-sonnet-4-20250514"),
      system,
      prompt: userMessage,
    });

    const encoder = new TextEncoder();
    const bodyStream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of result.textStream) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        } catch (error) {
          controller.error(error);
        }
      },
    });

    return new NextResponse(bodyStream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body or server error." },
      { status: 500 },
    );
  }
}
