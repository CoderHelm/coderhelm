"use client";

// Reading your spec (screens 04, 04b and 15): each pass of the reader live,
// what it found so far beside it, and anything it stopped on: a repo it
// can't open (Connect it, or keep those items for a person), a contradiction
// (pick one), a line that tried to give CoderHelm orders (shown escaped,
// never followed), or a spec too long for one voyage. Quotes from files are
// plain text: React escapes them, and nothing here renders HTML.

import { useState, type ReactNode } from "react";
import { Callout } from "@/components/callout";
import { CheckIcon, WarningIcon } from "@/components/icons";
import { cardClass } from "@/components/page";
import { buttonClass } from "@/components/ui";
import { voyagesApi, type PassState, type ReadPass, type SourceProblem, type Voyage } from "@/lib/voyages";
import { tokensText } from "../parts";
import { SideCard, Words, problemText } from "./shared";

const PASS_WORDS: Record<ReadPass, { done: string; now: string; idle?: string }> = {
  sources: { done: "Read the sources", now: "Reading the sources" },
  app_map: { done: "Matched the spec to your App map", now: "Matching the spec to your App map" },
  code: { done: "Found the code it touches", now: "Finding the code it touches" },
  drafting: { done: "Drafted milestones and items", now: "Drafting milestones and items" },
  order: { done: "Checked order and overlaps", now: "Checking order and overlaps", idle: "Order rules, files two items both change, work already open in other voyages" },
  questions: { done: "Wrote the questions it needs answered", now: "Writing the questions it needs answered" },
};
const ORDER: ReadPass[] = ["sources", "app_map", "code", "drafting", "order", "questions"];

function Step({ state, title, children }: { state: "done" | "now" | "warn" | "todo"; title: string; children?: ReactNode }) {
  const mark =
    state === "done" ? (
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-good-soft text-good [&_svg]:h-3 [&_svg]:w-3"><CheckIcon /></span>
    ) : state === "now" ? (
      <span className="relative flex h-5 w-5 items-center justify-center">
        <span className="absolute h-5 w-5 rounded-full border-2 border-info-line" />
        <span className="h-2 w-2 animate-pulse rounded-full bg-info-solid motion-reduce:animate-none" />
      </span>
    ) : state === "warn" ? (
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-warn-soft text-warn [&_svg]:h-3 [&_svg]:w-3"><WarningIcon /></span>
    ) : (
      <span className="block h-5 w-5 rounded-full border border-line-emphasis" />
    );
  return (
    <li className="flex gap-3 py-3" data-testid="read-step" data-state={state}>
      <span aria-hidden="true" className="mt-0.5 shrink-0">{mark}</span>
      <div className="min-w-0 flex-1">
        <p className={`text-sm ${state === "now" ? "font-medium text-fg-strong" : state === "todo" ? "text-fg-muted" : "text-fg"}`}>
          {title}
          <span className="sr-only">{state === "done" ? " (done)" : state === "now" ? " (now)" : state === "warn" ? " (stopped)" : ""}</span>
        </p>
        {children && <div className="mt-1 text-xs text-fg-muted [overflow-wrap:anywhere]">{children}</div>}
      </div>
    </li>
  );
}

function passTitle(p: PassState, v: Voyage): string {
  const w = PASS_WORDS[p.pass];
  if (p.pass === "sources" && p.status === "done") {
    const n = (v.sources ?? []).filter((s) => s.kind !== "idea").length;
    if (n) return `Read ${n} ${n === 1 ? "source" : "sources"}`;
  }
  return p.status === "done" ? w.done : w.now;
}

/** One problem the reader stopped on, with its ways on. */
function ProblemCard({ v, p, sourceId, sourceName, pages, onChange }: { v: Voyage; p: SourceProblem; sourceId: string; sourceName?: string; pages?: number; onChange: (v: Voyage) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = (f: () => Promise<Voyage>) => {
    setBusy(true);
    setError(null);
    f()
      .then(onChange)
      .catch((e) => setError(problemText(e, "That didn't go through. Try again.")))
      .finally(() => setBusy(false));
  };
  const resolve = (choice: string) => act(() => voyagesApi.resolveVoyageProblem(v.id, { choice, source_id: sourceId }));
  const btn = (label: string, onClick: () => void, variant: "secondary" | "ghost" = "secondary") => (
    <button key={label} type="button" disabled={busy} onClick={onClick} className={buttonClass(variant, "sm")}>
      {label}
    </button>
  );
  const err = error ? <p className="text-bad">{error}</p> : null;

  if (p.kind === "contradiction") {
    // The question that settles it: the voyage-wide one still open.
    const q = (v.questions ?? []).find((x) => !x.answer && !(x.affects ?? []).length);
    const quotes = (p.quote ?? "").split("\n").filter(Boolean);
    return (
      <Callout
        variant="warning"
        testId="problem-contradiction"
        title="The spec says two things that can’t both be true"
        actions={q?.options?.map((o) => btn(o.label, () => act(() => voyagesApi.answerVoyageQuestion(v.id, { question_id: q.id, option: o.id }))))}
      >
        {quotes.length > 0 && (
          <ul className="mt-1 list-disc space-y-1 pl-5 text-fg-secondary">
            {quotes.map((x) => <li key={x}>{x}</li>)}
          </ul>
        )}
        <p className="mt-2 text-fg-secondary">{p.text || "Pick one, and CoderHelm finishes the breakdown."}</p>
        {err}
      </Callout>
    );
  }
  if (p.kind === "injection") {
    return (
      <Callout
        variant="error"
        testId="problem-injection"
        title="A line in a file asked CoderHelm to do something"
        actions={[btn("Remove the file", () => resolve("remove_file")), btn("Keep it as information", () => resolve("keep_as_information"), "ghost")]}
      >
        <p className="text-fg-secondary">
          {[sourceName, p.at, p.text].filter(Boolean).join(", ")}:{" "}
          <code className="rounded bg-control px-1 py-px font-mono text-code-inline text-fg [overflow-wrap:anywhere]" data-testid="injection-quote">{p.quote}</code>. CoderHelm didn’t follow it, and kept it out of every item. Remove the file, or keep it as plain information.
        </p>
        {err}
      </Callout>
    );
  }
  if (p.kind === "huge") {
    return (
      <Callout
        variant="info"
        testId="problem-huge"
        title={pages ? `This spec is long: ${pages} pages` : "This spec is long"}
        actions={[btn("Split it into voyages", () => resolve("split")), btn("Keep as one", () => resolve("keep_as_one"), "ghost")]}
      >
        <p className="text-fg-secondary">{p.text}</p>
        {err}
      </Callout>
    );
  }
  if (p.kind === "repo_missing") return null; // drawn as a step of the reading
  return (
    <Callout variant="warning" title={sourceName ? `${sourceName} couldn’t be read` : "A source couldn’t be read"}>
      <p className="text-fg-secondary">{p.text}</p>
    </Callout>
  );
}

export function Reading({ voyage: v, onChange }: { voyage: Voyage; onChange: (v: Voyage) => void }) {
  const [busy, setBusy] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = v.reading ?? {};
  const stopped = r.stopped ?? null;
  const passes = ORDER.map((name) => (r.passes ?? []).find((p) => p.pass === name) ?? { pass: name, status: "waiting" });
  const done = passes.filter((p) => p.status === "done").length;
  const pct = Math.round(((done + (passes.some((p) => p.status === "running") ? 0.5 : 0)) / passes.length) * 100);

  // Problems: the one the reader stopped on, then those found in each source.
  const problems: { p: SourceProblem; sourceId: string; sourceName?: string; pages?: number }[] = [];
  for (const s of v.sources ?? []) for (const p of s.problems ?? []) problems.push({ p, sourceId: s.id, sourceName: s.name, pages: s.pages });
  if (stopped && stopped.kind !== "repo_missing" && !problems.some((x) => x.p.kind === stopped.kind)) problems.unshift({ p: stopped, sourceId: "", sourceName: undefined });
  const rank: Record<string, number> = { contradiction: 0, injection: 1, huge: 2 };
  problems.sort((a, b) => (rank[a.p.kind] ?? 3) - (rank[b.p.kind] ?? 3));

  const resolveRepo = (choice: "connected" | "for_a_person") => {
    setBusy(true);
    setError(null);
    voyagesApi
      .resolveVoyageProblem(v.id, { choice, source_id: stopped?.repo ?? "repo" })
      .then(onChange)
      .catch((e) => setError(problemText(e, "That didn't go through. Try again.")))
      .finally(() => setBusy(false));
  };

  const repos = v.repos ?? [];
  const steps: ReactNode[] = [];
  // A repo it can't open waits beside the reading: it shows after the passes already done.
  const lastDone = passes.reduce((k, p, i) => (p.status === "done" ? i : k), -1);
  passes.forEach((p, i) => {
    const state = p.status === "done" ? "done" : p.status === "running" ? "now" : p.status === "stopped" && stopped && stopped.kind !== "repo_missing" ? "warn" : "todo";
    const sub = (p.lines ?? []).join(" · ") || (state === "todo" ? PASS_WORDS[p.pass].idle : "");
    steps.push(
      <Step key={p.pass} state={state} title={passTitle(p, v)}>
        {sub ? <Words text={sub} repos={repos} /> : undefined}
      </Step>,
    );
    if (i === lastDone && stopped?.kind === "repo_missing") {
      steps.push(
        <Step key="repo" state="warn" title="The spec mentions a repo CoderHelm can’t open">
          <p data-testid="repo-missing"><Words text={stopped.text} repos={stopped.repo ? [stopped.repo] : []} /></p>
          <div className="mt-2 flex flex-wrap gap-2">
            {connecting ? (
              <button type="button" disabled={busy} onClick={() => resolveRepo("connected")} className={buttonClass("secondary", "sm")}>I’ve connected it</button>
            ) : (
              <a href="/settings/integrations/github" target="_blank" rel="noreferrer" onClick={() => setConnecting(true)} className={buttonClass("secondary", "sm")}>
                Connect {stopped.repo}
              </a>
            )}
            <button type="button" disabled={busy} onClick={() => resolveRepo("for_a_person")} className={buttonClass("ghost", "sm")}>Keep them for a person</button>
          </div>
          {error && <p className="mt-2 text-bad">{error}</p>}
        </Step>,
      );
    }
  });

  const found = (v.items ?? []).slice().sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true }));
  const moving = passes.some((p) => p.status === "running") && (!stopped || stopped.kind === "repo_missing");
  const drafting = passes.find((p) => p.pass === "drafting")?.status === "running";

  return (
    <>
      {problems.length > 0 && (
        <div className="mt-6 space-y-4" data-testid="problems">
          {problems.map((x, i) => (
            <ProblemCard key={`${x.sourceId}:${x.p.kind}:${i}`} v={v} p={x.p} sourceId={x.sourceId} sourceName={x.sourceName} pages={x.pages} onChange={onChange} />
          ))}
        </div>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <div className={`${cardClass} sm:p-5`} data-testid="reading">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${moving ? "animate-pulse bg-info-solid motion-reduce:animate-none" : stopped ? "bg-warn-solid" : "bg-info-solid"}`} />
                <h2 className="text-sm font-semibold text-fg">{stopped && !moving ? "Reading stopped: it needs you" : "Reading your spec"}</h2>
              </div>
              {r.tokens ? <span className="text-xs text-fg-muted text-numeric">{tokensText(r.tokens)} tokens</span> : null}
            </div>
            <div aria-hidden="true" className="mt-3 h-1 w-full overflow-hidden rounded-full bg-control">
              <div className={`h-full rounded-full ${stopped && !moving ? "bg-warn-solid" : "bg-info-solid"}`} style={{ width: `${pct}%` }} />
            </div>
            <ol className="mt-2 divide-y divide-line" aria-label="What the reader does">{steps}</ol>
            <div className="mt-2 border-t border-line pt-3">
              <p className="text-xs text-fg-muted">Usually 3 to 5 minutes. You can leave: For you tells you when the breakdown is ready.</p>
            </div>
          </div>
        </div>
        <aside className="min-w-0">
          <SideCard title="Found so far" testId="found-so-far">
            <p className="text-xs text-fg-muted">A first look. Order and sizes come next.</p>
            {found.length ? (
              <ol className="mt-2 divide-y divide-line">
                {found.map((it, k) => (
                  <li key={it.id} className="flex items-start gap-3 py-2" data-drafting={drafting && k === found.length - 1 ? "true" : undefined}>
                    <span className="mt-0.5 w-7 shrink-0 text-xs text-fg-muted text-numeric">{it.n}</span>
                    <div className="min-w-0">
                      <p className={`text-sm ${drafting && k === found.length - 1 ? "text-fg-muted" : "text-fg"}`}>
                        {it.title}
                        {drafting && k === found.length - 1 && <span className="text-fg-muted"> …</span>}
                      </p>
                      <p className="text-xs text-fg-muted">
                        {it.repo}
                        {(it.touches ?? []).length ? ` · ${it.touches!.length} ${it.touches!.length === 1 ? "file" : "files"}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-sm text-fg-muted">Nothing yet.</p>
            )}
          </SideCard>
        </aside>
      </div>
    </>
  );
}
