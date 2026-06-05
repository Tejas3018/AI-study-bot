import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase";

type SaveConceptRequestBody = {
  subject?: unknown;
  concept?: unknown;
  masteryLevel?: unknown;
  overviewGist?: unknown;
  deepDiveGist?: unknown;
  strongAreas?: unknown;
  weakAreas?: unknown;
  nextSteps?: unknown;
  notes?: unknown;
};

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function normalizeText(value: unknown): string {
  return isString(value) ? value.trim() : "";
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as SaveConceptRequestBody;

    const subject = normalizeText(body.subject);
    const concept = normalizeText(body.concept);
    const masteryLevel = normalizeText(body.masteryLevel);
    const overviewGist = normalizeText(body.overviewGist);
    const deepDiveGist = normalizeStringArray(body.deepDiveGist);
    const strongAreas = normalizeStringArray(body.strongAreas);
    const weakAreas = normalizeStringArray(body.weakAreas);
    const nextSteps = normalizeStringArray(body.nextSteps);
    const notes = normalizeText(body.notes);

    if (!subject || !concept) {
      return NextResponse.json(
        { error: "subject and concept must be non-empty strings." },
        { status: 400 },
      );
    }

    const supabase = createClient();
    const lastUpdated = new Date().toISOString();

    const { data, error } = await supabase
      .from("concepts")
      .upsert(
        {
          subject,
          concept,
          mastery_level: masteryLevel,
          overview_gist: overviewGist,
          deep_dive_gist: deepDiveGist,
          strong_areas: strongAreas,
          weak_areas: weakAreas,
          next_steps: nextSteps,
          notes,
          last_updated: lastUpdated,
        },
        {
          onConflict: "subject,concept",
        },
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: "Failed to save concept in Supabase." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      concept: data,
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body or server error." },
      { status: 500 },
    );
  }
}
