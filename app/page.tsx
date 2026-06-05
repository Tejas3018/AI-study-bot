"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type DetectedConcept = {
  subject: string;
  concept: string;
};

type SaveConceptPayload = {
  subject: string;
  concept: string;
  masteryLevel: string;
  overviewGist: string;
  deepDiveGist: string[];
  strongAreas: string[];
  weakAreas: string[];
  nextSteps: string[];
  notes: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  detectedConcept: DetectedConcept | null;
  savePayload: SaveConceptPayload | null;
  saveStatus: "idle" | "saving" | "saved" | "error";
};

type SectionKey =
  | "overview"
  | "deepDive"
  | "strongAreas"
  | "weakAreas"
  | "nextSteps"
  | "notes";

const starterPrompts = [
  "Explain photosynthesis like I'm just starting biology.",
  "Help me understand recursion in programming.",
  "What is the chain rule in calculus?",
];

function createId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

function normalizeText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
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

function firstParagraph(text: string): string {
  return (
    text
      .split(/\n\s*\n/)
      .map((part) => part.replace(/\s+/g, " ").trim())
      .find(Boolean) ?? ""
  );
}

function bulletToText(line: string): string {
  return line.replace(/^[-*•]\s*/, "").trim();
}

function toParagraph(lines: string[]): string {
  return lines
    .map((line) => bulletToText(line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function toList(lines: string[]): string[] {
  return lines
    .map((line) => bulletToText(line))
    .flatMap((line) => line.split(/\s*[;|]\s*/))
    .map((line) => line.trim())
    .filter(Boolean);
}

function getHeadingInfo(line: string): {
  section: SectionKey;
  inlineValue: string;
} | null {
  const cleaned = line
    .replace(/^#+\s*/, "")
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .replace(/:$/, "")
    .trim();

  const definitions: Array<{ labels: string[]; section: SectionKey }> = [
    { labels: ["overview", "summary"], section: "overview" },
    { labels: ["deep dive", "details", "explanation"], section: "deepDive" },
    { labels: ["strong areas", "strengths"], section: "strongAreas" },
    { labels: ["weak areas", "gaps", "weaknesses"], section: "weakAreas" },
    { labels: ["next steps", "practice next"], section: "nextSteps" },
    { labels: ["notes", "note"], section: "notes" },
  ];

  for (const definition of definitions) {
    for (const label of definition.labels) {
      if (cleaned.toLowerCase() === label) {
        return { section: definition.section, inlineValue: "" };
      }

      const prefix = `${label}:`;
      if (cleaned.toLowerCase().startsWith(prefix)) {
        return {
          section: definition.section,
          inlineValue: cleaned.slice(prefix.length).trim(),
        };
      }
    }
  }

  return null;
}

function deriveMasteryLevel(
  text: string,
  strongAreas: string[],
  weakAreas: string[],
) {
  const explicitMatch = text.match(
    /\b(?:mastery level|level)\s*:\s*(Introduced|Developing|Proficient|Strong)\b/i,
  );

  if (explicitMatch) {
    return explicitMatch[1];
  }

  if (strongAreas.length >= 2 && weakAreas.length === 0) {
    return "Proficient";
  }

  if (strongAreas.length > 0 && weakAreas.length > 0) {
    return "Developing";
  }

  return "Introduced";
}

function parseAssistantResponse(
  text: string,
  detectedConcept: DetectedConcept,
): SaveConceptPayload {
  const sections: Record<SectionKey | "body", string[]> = {
    body: [],
    overview: [],
    deepDive: [],
    strongAreas: [],
    weakAreas: [],
    nextSteps: [],
    notes: [],
  };

  let currentSection: SectionKey | "body" = "body";

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line) {
      continue;
    }

    const headingInfo = getHeadingInfo(line);

    if (headingInfo) {
      currentSection = headingInfo.section;

      if (headingInfo.inlineValue) {
        sections[currentSection].push(headingInfo.inlineValue);
      }

      continue;
    }

    sections[currentSection].push(line);
  }

  const overviewGist =
    toParagraph(sections.overview) ||
    firstParagraph(text).slice(0, 400) ||
    text.slice(0, 400);
  const deepDiveGist = toList(sections.deepDive);
  const strongAreas = toList(sections.strongAreas);
  const weakAreas = toList(sections.weakAreas);
  const nextSteps = toList(sections.nextSteps);
  const notes = toParagraph(sections.notes) || text.trim();
  const fallbackSentences = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .slice(0, 3);

  return {
    subject: detectedConcept.subject,
    concept: detectedConcept.concept,
    masteryLevel: deriveMasteryLevel(text, strongAreas, weakAreas),
    overviewGist,
    deepDiveGist: deepDiveGist.length > 0 ? deepDiveGist : fallbackSentences,
    strongAreas,
    weakAreas,
    nextSteps,
    notes,
  };
}

async function readTextStream(
  response: Response,
  onChunk: (content: string) => void,
) {
  if (!response.body) {
    throw new Error("Missing response body.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = "";

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    fullText = `${fullText}${decoder.decode(value, { stream: true })}`;
    onChunk(fullText);
  }

  return `${fullText}${decoder.decode()}`;
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const canSend = useMemo(
    () => input.trim().length > 0 && !isSending,
    [input, isSending],
  );

  async function handleSaveProgress(messageId: string) {
    const message = messages.find((entry) => entry.id === messageId);

    if (!message?.savePayload || message.saveStatus === "saving") {
      return;
    }

    setMessages((current) =>
      current.map((entry) =>
        entry.id === messageId ? { ...entry, saveStatus: "saving" } : entry,
      ),
    );

    try {
      const response = await fetch("/api/save-concept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(message.savePayload),
      });

      if (!response.ok) {
        throw new Error("Save failed.");
      }

      setMessages((current) =>
        current.map((entry) =>
          entry.id === messageId ? { ...entry, saveStatus: "saved" } : entry,
        ),
      );
    } catch {
      setMessages((current) =>
        current.map((entry) =>
          entry.id === messageId ? { ...entry, saveStatus: "error" } : entry,
        ),
      );
    }
  }

  async function handleSend(messageOverride?: string) {
    const userMessage = (messageOverride ?? input).trim();

    if (!userMessage || isSending) {
      return;
    }

    const userMessageId = createId();
    const assistantMessageId = createId();

    setErrorMessage("");
    setInput("");
    setIsSending(true);
    setMessages((current) => [
      ...current,
      {
        id: userMessageId,
        role: "user",
        content: userMessage,
        detectedConcept: null,
        savePayload: null,
        saveStatus: "idle",
      },
      {
        id: assistantMessageId,
        role: "assistant",
        content: "",
        detectedConcept: null,
        savePayload: null,
        saveStatus: "idle",
      },
    ]);

    try {
      let detectedConcept: DetectedConcept = { subject: "", concept: "" };

      try {
        const detectResponse = await fetch("/api/detect-concept", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ userMessage }),
        });

        if (detectResponse.ok) {
          detectedConcept = normalizeDetectedConcept(await detectResponse.json());
        }
      } catch {
        detectedConcept = { subject: "", concept: "" };
      }

      const chatResponse = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userMessage,
          subject: detectedConcept.subject,
          concept: detectedConcept.concept,
        }),
      });

      if (!chatResponse.ok || !chatResponse.body) {
        throw new Error("Chat request failed.");
      }

      const assistantContent = await readTextStream(chatResponse, (content) => {
        setMessages((current) =>
          current.map((entry) =>
            entry.id === assistantMessageId
              ? {
                  ...entry,
                  content,
                  detectedConcept,
                }
              : entry,
          ),
        );
      });

      const hasDetectedConcept =
        detectedConcept.subject.length > 0 && detectedConcept.concept.length > 0;

      setMessages((current) =>
        current.map((entry) =>
          entry.id === assistantMessageId
            ? {
                ...entry,
                content: assistantContent.trim(),
                detectedConcept,
                savePayload: hasDetectedConcept
                  ? parseAssistantResponse(assistantContent, detectedConcept)
                  : null,
              }
            : entry,
        ),
      );
    } catch {
      const fallbackMessage =
        "I ran into a problem while generating the response. Please try again.";

      setErrorMessage(fallbackMessage);
      setMessages((current) =>
        current.map((entry) =>
          entry.id === assistantMessageId
            ? {
                ...entry,
                content: fallbackMessage,
                detectedConcept: null,
                savePayload: null,
              }
            : entry,
        ),
      );
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-zinc-950 text-zinc-100">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl shadow-black/30">
          <div className="border-b border-zinc-800 px-5 py-4 sm:px-6">
            <h1 className="text-2xl font-semibold text-white">Study Chat</h1>
            <p className="mt-2 text-sm text-zinc-400">
              Ask about any concept, get an adaptive explanation, and save your
              progress for later.
            </p>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-3xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-10 text-center">
                  <h2 className="text-xl font-medium text-white">
                    Start a conversation
                  </h2>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-400">
                    Ask for an explanation, revision help, or a breakdown of any
                    topic you are learning.
                  </p>
                  <div className="mt-6 flex w-full max-w-2xl flex-wrap justify-center gap-2">
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSend(prompt)}
                        className="rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm text-zinc-200 transition hover:border-blue-500 hover:text-white"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {messages.map((message) => {
                const isUser = message.role === "user";
                const hasDetectedConcept =
                  message.detectedConcept?.subject && message.detectedConcept?.concept;

                return (
                  <div
                    key={message.id}
                    className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    <div className="max-w-3xl">
                      <div
                        className={`rounded-2xl px-4 py-3 shadow-lg ${
                          isUser
                            ? "bg-blue-950 text-blue-50"
                            : "border border-zinc-800 bg-zinc-900 text-zinc-100"
                        }`}
                      >
                        <p className="whitespace-pre-wrap text-sm leading-7">
                          {message.content || (isUser ? "" : "Thinking...")}
                        </p>
                      </div>

                      {!isUser && hasDetectedConcept ? (
                        <div className="mt-2 flex flex-wrap items-center gap-3 px-1">
                          <span className="text-xs text-zinc-500">
                            {message.detectedConcept?.subject} /{" "}
                            {message.detectedConcept?.concept}
                          </span>
                          {message.savePayload ? (
                            <button
                              type="button"
                              onClick={() => void handleSaveProgress(message.id)}
                              disabled={
                                message.saveStatus === "saving" ||
                                message.saveStatus === "saved"
                              }
                              className="rounded-full border border-zinc-700 px-3 py-1 text-xs font-medium text-zinc-200 transition hover:border-blue-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {message.saveStatus === "saving"
                                ? "Saving..."
                                : message.saveStatus === "saved"
                                  ? "Saved"
                                  : "Save progress"}
                            </button>
                          ) : null}
                          {message.saveStatus === "error" ? (
                            <span className="text-xs text-rose-400">
                              Could not save progress.
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}

              <div ref={endOfMessagesRef} />
            </div>

            <div className="border-t border-zinc-800 bg-zinc-950/90 px-4 py-4 sm:px-6">
              {errorMessage ? (
                <p className="mb-3 text-sm text-rose-400">{errorMessage}</p>
              ) : null}

              <div className="flex items-end gap-3">
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder="Ask about a concept you want to study..."
                  rows={3}
                  className="min-h-[72px] flex-1 resize-none rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-white outline-none transition placeholder:text-zinc-500 focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={!canSend}
                  className="rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-blue-900 disabled:text-blue-200"
                >
                  {isSending ? "Sending..." : "Send"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
