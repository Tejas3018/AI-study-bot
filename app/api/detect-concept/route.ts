import { anthropic } from "@ai-sdk/anthropic";
import { generateText, Output } from "ai";
import { NextResponse } from "next/server";

type DetectConceptRequestBody = {
  userMessage?: unknown;
};

type DetectedConcept = {
  subject: string;
  concept: string;
};

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function normalizeText(value: unknown): string {
  return isString(value) ? value.trim() : "";
}

function normalizeDetectedConcept(value: unknown): DetectedConcept {
  if (!value || typeof value !== "object") {
    return { subject: "", concept: "" };
  }

  const candidate = value as {
    subject?: unknown;
    concept?: unknown;
  };

  return {
    subject: normalizeText(candidate.subject),
    concept: normalizeText(candidate.concept),
  };
}

const systemPrompt = [
  "You extract study topics from user messages.",
  "Return only a JSON object with exactly two string fields: subject and concept.",
  'If the message is not about studying, learning, revising, practicing, or understanding a concept, return {"subject":"","concept":""}.',
  "Keep subject broad, such as Biology, Algebra, Chemistry, History, or Programming.",
  "Keep concept specific, such as photosynthesis, quadratic equations, covalent bonds, the French Revolution, or recursion.",
  "Do not include explanations, markdown, or extra keys.",
].join("\n");

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as DetectConceptRequestBody;
    const userMessage = normalizeText(body.userMessage);

    if (!userMessage) {
      return NextResponse.json(
        { error: "userMessage must be a non-empty string." },
        { status: 400 },
      );
    }

    const result = await generateText({
      model: anthropic("claude-haiku-4-5-20251001"),
      system: systemPrompt,
      prompt: userMessage,
      output: Output.json({
        name: "detectedConcept",
        description:
          "A JSON object with string fields subject and concept extracted from a study-related message.",
      }),
    });

    const detectedConcept = normalizeDetectedConcept(result.output);

    return NextResponse.json(detectedConcept);
  } catch {
    return NextResponse.json(
      { error: "Invalid request body or server error." },
      { status: 500 },
    );
  }
}
