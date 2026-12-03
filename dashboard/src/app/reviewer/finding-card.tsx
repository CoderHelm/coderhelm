"use client";

import { InlineMarkdown, Markdown } from "@/components/markdown";
import { cardClass } from "@/components/page";
import { Chip, type Tone } from "@/components/list";
import { focusRing } from "@/components/ui";
import { langFromPath } from "@/lib/highlight";
import { fileUrl, type Finding } from "./detail/findings";

// One finding as the review page and the session page show it: its severity
// and kind, a title that says what goes wrong, its place linked to the file
// on GitHub at the reviewed commit, and the reasoning with the suggested fix.

/** One severity vocabulary: the same words and colours as the risk on the list. */
export const SEVERITY_TONE: Record<string, Tone> = {
  blocking: "danger",
  high: "danger",
  medium: "waiting",
  low: "neutral",
  nit: "muted",
};

const KIND_WORD: Record<string, string> = {
  defect: "Defect",
  concern: "Unverified concern",
  question: "Question",
  note: "Note",
  suggestion: "Suggestion",
};

/** "blocking" → "Blocking"; unknown words still read as words. */
export const sentence = (w: string) => (w ? w.charAt(0).toUpperCase() + w.slice(1).replace(/_/g, " ").toLowerCase() : w);

/** "src/a.ts:12", or "" without a file. */
export function findingPlace(f: Pick<Finding, "file" | "line">): string {
  return f.file ? `${f.file}${f.line > 0 ? `:${f.line}` : ""}` : "";
}

/** The finding's place, linked to the file at the reviewed commit when it can be. */
export function FindingPlace({ f, repo, sha }: { f: Finding; repo: string; sha: string }) {
  const where = findingPlace(f);
  if (!where) return null;
  const url = fileUrl(repo, sha, f.file, f.line);
  if (!url) return <p className="text-xs text-zinc-400 [overflow-wrap:anywhere]"><code>{where}</code></p>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      data-testid="finding-place"
      className={`inline-block max-w-full rounded text-xs text-zinc-400 underline decoration-zinc-700 underline-offset-2 hover:text-zinc-200 hover:decoration-zinc-400 [overflow-wrap:anywhere] ${focusRing}`}
    >
      <code>{where}</code>
      <span className="sr-only"> (opens the file on GitHub)</span>
    </a>
  );
}

export function FindingChips({ f }: { f: Finding }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Chip tone={SEVERITY_TONE[f.severity] ?? "neutral"}>{sentence(f.severity)}</Chip>
      {f.kind && <Chip tone="muted">{KIND_WORD[f.kind] ?? sentence(f.kind)}</Chip>}
    </span>
  );
}

export function FindingTitle({ f }: { f: Finding }) {
  return f.title ? <InlineMarkdown>{f.title}</InlineMarkdown> : <>Untitled finding</>;
}

/** The finding's reasoning and fix, as the reviewer wrote them. */
export function FindingBody({ f }: { f: Finding }) {
  if (!f.body) return null;
  return (
    <div className="min-w-0 overflow-x-auto [&_p:last-child]:mb-0">
      <Markdown codeLang={langFromPath(f.file)}>{f.body}</Markdown>
    </div>
  );
}

export function FindingCard({ f, repo, sha, id, accent = false }: { f: Finding; repo: string; sha: string; id?: string; accent?: boolean }) {
  return (
    <li id={id} className={`${cardClass} scroll-mt-20 space-y-2 ${accent ? "border-l-2 border-l-red-400/70" : ""}`} data-testid="finding">
      <FindingChips f={f} />
      <h3 className="text-sm font-semibold text-zinc-100 [overflow-wrap:anywhere]">
        <FindingTitle f={f} />
      </h3>
      <FindingPlace f={f} repo={repo} sha={sha} />
      <FindingBody f={f} />
    </li>
  );
}
