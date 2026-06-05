import { createClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type ConceptRow = {
  subject: string | null;
  concept: string | null;
  mastery_level: string | null;
  strong_areas: unknown;
  weak_areas: unknown;
  next_steps: unknown;
  last_updated: string | null;
};

const masteryScores: Record<string, number> = {
  Strong: 4,
  Proficient: 3,
  Developing: 2,
  Introduced: 1,
  "In Progress": 0,
};

function normalizeText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function getMasteryScore(level: string): number {
  return masteryScores[level] ?? 0;
}

function getMasteryPercent(level: string): number {
  return Math.round((getMasteryScore(level) / 4) * 100);
}

function getAverageMasteryPercent(levels: string[]): number {
  if (levels.length === 0) {
    return 0;
  }

  const total = levels.reduce((sum, level) => sum + getMasteryScore(level), 0);
  return Math.round((total / (levels.length * 4)) * 100);
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function getSubjectPillClasses(subject: string): string {
  const classes: Record<string, string> = {
    Physics: "border-blue-400/30 bg-blue-500/15 text-blue-200",
    Biology: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200",
    Mathematics: "border-purple-400/30 bg-purple-500/15 text-purple-200",
    "Computer Science": "border-orange-400/30 bg-orange-500/15 text-orange-200",
    Chemistry: "border-rose-400/30 bg-rose-500/15 text-rose-200",
  };

  return classes[subject] ?? "border-zinc-600 bg-zinc-800 text-zinc-200";
}

function getMasteryBadgeClasses(level: string): string {
  const classes: Record<string, string> = {
    Strong: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200",
    Proficient: "border-sky-400/30 bg-sky-500/15 text-sky-200",
    Developing: "border-amber-400/30 bg-amber-500/15 text-amber-200",
    Introduced: "border-violet-400/30 bg-violet-500/15 text-violet-200",
    "In Progress": "border-zinc-500/30 bg-zinc-500/15 text-zinc-200",
  };

  return classes[level] ?? "border-zinc-500/30 bg-zinc-500/15 text-zinc-200";
}

function renderTags(
  label: string,
  items: string[],
  tagClasses: string,
  emptyLabel: string,
) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
      <h3 className="text-sm font-semibold text-white">{label}</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {items.length > 0 ? (
          items.map((item) => (
            <span
              key={`${label}-${item}`}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${tagClasses}`}
            >
              {item}
            </span>
          ))
        ) : (
          <span className="text-sm text-zinc-500">{emptyLabel}</span>
        )}
      </div>
    </div>
  );
}

export default async function DashboardPage() {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("concepts")
    .select(
      "subject, concept, mastery_level, strong_areas, weak_areas, next_steps, last_updated",
    )
    .order("last_updated", { ascending: false });

  const concepts = ((data ?? []) as ConceptRow[]).map((concept) => {
    const subject = normalizeText(concept.subject) || "Unknown Subject";
    const conceptName = normalizeText(concept.concept) || "Untitled Concept";
    const masteryLevel = normalizeText(concept.mastery_level) || "In Progress";

    return {
      subject,
      conceptName,
      masteryLevel,
      masteryPercent: getMasteryPercent(masteryLevel),
      strongAreas: normalizeStringArray(concept.strong_areas),
      weakAreas: normalizeStringArray(concept.weak_areas),
      nextSteps: normalizeStringArray(concept.next_steps),
      lastUpdated: normalizeText(concept.last_updated),
    };
  });

  const totalConcepts = concepts.length;
  const uniqueSubjects = new Set(concepts.map((concept) => concept.subject)).size;
  const averageMastery = getAverageMasteryPercent(
    concepts.map((concept) => concept.masteryLevel),
  );

  return (
    <div className="flex flex-1 flex-col bg-zinc-950 text-zinc-100">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
        <section className="rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl shadow-black/30">
          <div className="border-b border-zinc-800 px-5 py-5 sm:px-6">
            <h1 className="text-2xl font-semibold text-white">Dashboard</h1>
            <p className="mt-1 text-sm text-zinc-400">
              Review your studied concepts, see mastery trends, and open each card
              for strengths, weak areas, and next steps.
            </p>
          </div>

          <div className="grid gap-4 border-b border-zinc-800 px-5 py-5 sm:grid-cols-3 sm:px-6">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <p className="text-sm text-zinc-400">Total Concepts Studied</p>
              <p className="mt-2 text-3xl font-semibold text-white">
                {totalConcepts}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <p className="text-sm text-zinc-400">Unique Subjects</p>
              <p className="mt-2 text-3xl font-semibold text-white">
                {uniqueSubjects}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <p className="text-sm text-zinc-400">Average Mastery Score</p>
              <p className="mt-2 text-3xl font-semibold text-white">
                {averageMastery}%
              </p>
            </div>
          </div>

          <div className="px-5 py-5 sm:px-6">
            {error ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                Could not load concepts from Supabase.
              </div>
            ) : null}

            {concepts.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-12 text-center">
                <h2 className="text-xl font-medium text-white">
                  No saved concepts yet
                </h2>
                <p className="mt-2 text-sm text-zinc-400">
                  Use the chat page and save progress after a response to build your
                  study dashboard.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {concepts.map((concept) => (
                  <details
                    key={`${concept.subject}-${concept.conceptName}`}
                    className="group rounded-3xl border border-zinc-800 bg-zinc-900/50 transition open:border-zinc-700 open:bg-zinc-900/80"
                  >
                    <summary className="cursor-pointer list-none px-5 py-5 [&::-webkit-details-marker]:hidden">
                      <div className="flex flex-col gap-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <span
                            className={`rounded-full border px-3 py-1 text-xs font-medium ${getSubjectPillClasses(
                              concept.subject,
                            )}`}
                          >
                            {concept.subject}
                          </span>
                          <span
                            className={`rounded-full border px-3 py-1 text-xs font-medium ${getMasteryBadgeClasses(
                              concept.masteryLevel,
                            )}`}
                          >
                            {concept.masteryLevel}
                          </span>
                          <span className="ml-auto text-xs text-zinc-500">
                            Updated {formatDate(concept.lastUpdated)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <h2 className="text-xl font-semibold text-white">
                              {concept.conceptName}
                            </h2>
                            <p className="mt-1 text-sm text-zinc-400">
                              Click to expand saved strengths, gaps, and next steps.
                            </p>
                          </div>
                          <span className="text-sm text-zinc-500 transition group-open:rotate-180">
                            v
                          </span>
                        </div>

                        <div>
                          <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
                            <span>Progress</span>
                            <span>{concept.masteryPercent}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-zinc-800">
                            <div
                              className="h-2 rounded-full bg-blue-500"
                              style={{ width: `${concept.masteryPercent}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </summary>

                    <div className="grid gap-4 border-t border-zinc-800 px-5 py-5 sm:grid-cols-3">
                      {renderTags(
                        "Strong Areas",
                        concept.strongAreas,
                        "border-emerald-400/30 bg-emerald-500/15 text-emerald-200",
                        "No strong areas saved yet.",
                      )}
                      {renderTags(
                        "Weak Areas",
                        concept.weakAreas,
                        "border-rose-400/30 bg-rose-500/15 text-rose-200",
                        "No weak areas saved yet.",
                      )}
                      {renderTags(
                        "Next Steps",
                        concept.nextSteps,
                        "border-sky-400/30 bg-sky-500/15 text-sky-200",
                        "No next steps saved yet.",
                      )}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
