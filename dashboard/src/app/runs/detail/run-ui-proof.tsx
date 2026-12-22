"use client";

// The UI proof of the run's pull request head: each acceptance criterion
// clicked through in a real browser on the head and on the base, by
// CoderHelm's own driver. Each criterion shows its verdict and the base's
// and the head's deciding frames side by side, cut to what the assertion is
// about (desktop or phone width), each opening the whole page. The GIF, the
// videos, the traces, the scenario's steps and every frame are one click
// away. What wasn't verified is always said. The media live on CoderHelm's
// private screenshots ref in the repository, so they open only for people
// who can read it.

import { useEffect, useState } from "react";
import type { RunUiProof, RunUiProofAssertion, RunUiProofCriterion, RunUiProofLeg } from "@/lib/api";
import { SectionHeading } from "@/components/page";
import { Chip, type Tone } from "@/components/list";
import { Disclosure } from "@/components/disclosure";
import { focusRing } from "@/components/ui";

type Width = "desktop" | "phone";

/** Only an https address is followed or shown. */
const safe = (u: string) => (u.startsWith("https://") ? u : "");

const VERDICT: Record<string, { label: string; tone: Tone }> = {
  shown: { label: "Works now", tone: "success" },
  already_true: { label: "Worked before too", tone: "info" },
  head_only: { label: "Works now", tone: "success" },
  fails: { label: "Still broken", tone: "danger" },
  unverified: { label: "Couldn't check", tone: "waiting" },
};

const CHECK: Record<string, { label: string; tone: Tone }> = {
  neutral: { label: "Doesn't block merging", tone: "neutral" },
  success: { label: "Required to merge: passing", tone: "success" },
  failure: { label: "Required to merge: not passing", tone: "danger" },
};

function result(a: RunUiProofAssertion): { word: string; className: string } {
  if (a.passed === true) return { word: "passed", className: "text-good" };
  if (a.passed === false) return { word: "failed", className: "text-bad" };
  return { word: "not run", className: "text-fg-muted" };
}

/** The decisive assertion of a leg: its first failure, else its last. */
function decisive(leg: RunUiProofLeg): RunUiProofAssertion | undefined {
  return leg.assertions.find((a) => a.passed === false) ?? leg.assertions[leg.assertions.length - 1];
}

/** One frame, cut to its assertion, opening the whole page. */
function Frame({ a, width, alt }: { a: RunUiProofAssertion; width: Width; alt: string }) {
  const src = safe(width === "phone" ? a.phone : a.desktop);
  const full = safe(width === "phone" ? a.phone_full : a.desktop_full) || src;
  if (!src) return null;
  return (
    <a href={full} target="_blank" rel="noopener noreferrer" className={`block rounded-md border border-line bg-canvas ${focusRing}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a frame kept in the repository on GitHub, shown as it is */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className={width === "phone" ? "mx-auto h-auto w-full max-w-xs rounded-md" : "h-auto w-full rounded-md"}
        data-testid="ui-proof-frame"
        data-width={width}
      />
      <span className="sr-only"> (opens the whole page)</span>
    </a>
  );
}

/** One side's deciding frame, or why there is none. */
function SideFrame({ title, leg, width, criterion }: { title: string; leg: RunUiProofLeg; width: Width; criterion: string }) {
  const a = decisive(leg);
  const hidden = a?.dropped ? `Hidden: ${a.dropped.replace(/\.$/, "")}.` : "";
  return (
    <figure className="min-w-0 space-y-2" data-testid="ui-proof-side">
      <figcaption className="text-xs font-medium text-fg-secondary">{title}</figcaption>
      {!leg.ran ? (
        <p className="text-sm text-fg-muted">Not run{leg.why ? `: ${leg.why.replace(/\.$/, "")}` : ""}.</p>
      ) : a && safe(width === "phone" ? a.phone : a.desktop) ? (
        <>
          <Frame a={a} width={width} alt={`${title}: ${a.says} (${criterion})`} />
          <p className="text-xs text-fg-muted">
            {a.says}: <span className={result(a).className}>{result(a).word}</span>
          </p>
        </>
      ) : (
        <p className="rounded-md border border-line bg-canvas px-3 py-6 text-center text-sm text-fg-muted" data-testid="ui-proof-hidden">
          {hidden || "No picture was taken at this width."}
        </p>
      )}
    </figure>
  );
}

function Media({ leg, side }: { leg: RunUiProofLeg; side: string }) {
  const whose = side === "this pull request" ? "this pull request's" : `${side}'s`;
  const video = safe(leg.video);
  const trace = safe(leg.trace);
  if (!video && !trace) return null;
  return (
    <div className="space-y-2">
      {video && (
        <video
          controls
          preload="metadata"
          poster={safe(decisive(leg)?.desktop_full ?? "") || undefined}
          src={video}
          className="w-full max-w-xl rounded-md border border-line bg-canvas"
          aria-label={`Video of the scenario on ${side}`}
          data-testid="ui-proof-video"
        />
      )}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {video && (
          <a href={video} download className={`text-info underline-offset-2 hover:underline ${focusRing}`}>
            Download {whose} video
          </a>
        )}
        {trace && (
          <a href={trace} download className={`text-info underline-offset-2 hover:underline ${focusRing}`} data-testid="ui-proof-trace">
            Download {whose} trace
          </a>
        )}
      </p>
    </div>
  );
}

function AllFrames({ c, width, base: baseName }: { c: RunUiProofCriterion; width: Width; base: string }) {
  const rows = c.head.assertions.map((a, i) => ({ head: a, base: c.base.assertions[i] }));
  if (rows.length === 0) return null;
  return (
    <Disclosure summary={`Every frame, ${rows.length} check${rows.length === 1 ? "" : "s"}`}>
      <div className="hidden gap-3 text-xs font-medium text-fg-secondary md:grid md:grid-cols-2" aria-hidden="true">
        <span>Before: {baseName}</span>
        <span>After: this pull request</span>
      </div>
      <ol className="space-y-4">
        {rows.map(({ head, base }, i) => (
          <li key={i} className="space-y-2" data-testid="ui-proof-assertion">
            <p className="text-sm text-fg">
              {i + 1}. {head.says}{" "}
              {base ? (
                <>
                  <span className={result(base).className}>{baseName} {result(base).word}</span>,{" "}
                </>
              ) : null}
              <span className={result(head).className}>this pull request {result(head).word}</span>
            </p>
            {head.error && <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">{head.error}</p>}
            <div className="grid items-start gap-3 md:grid-cols-2">
              {base ? <Frame a={base} width={width} alt={`${baseName}: ${base.says}`} /> : <span />}
              <Frame a={head} width={width} alt={`This pull request: ${head.says}`} />
            </div>
          </li>
        ))}
      </ol>
    </Disclosure>
  );
}

function Criterion({ c, i, width, baseName, baseTitle, headTitle }: { c: RunUiProofCriterion; i: number; width: Width; baseName: string; baseTitle: string; headTitle: string }) {
  const v = VERDICT[c.verdict] ?? { label: c.verdict, tone: "neutral" as Tone };
  const gif = safe(c.head.gif);
  const hasMedia = !!(gif || safe(c.head.video) || safe(c.head.trace) || safe(c.base.video) || safe(c.base.trace));
  const errors = [...c.head.console_errors, ...c.head.failed_requests];
  return (
    <li className="space-y-3 rounded-lg border border-line bg-surface p-4" data-testid="ui-proof-criterion" data-verdict={c.verdict}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-medium text-fg [overflow-wrap:anywhere]">
          {i + 1}. {c.criterion}
          {c.page && <span className="ml-2 text-data font-normal text-fg-muted">{c.page}</span>}
        </p>
        <Chip tone={v.tone}>{v.label}</Chip>
      </div>
      <p className="text-sm text-fg-muted">{c.verdict_text.replace(/`/g, "")}</p>
      {(c.head.ran || c.base.ran) && (
        <div className="grid items-start gap-4 md:grid-cols-2">
          <SideFrame title={baseTitle} leg={c.base} width={width} criterion={c.criterion} />
          <SideFrame title={headTitle} leg={c.head} width={width} criterion={c.criterion} />
        </div>
      )}
      {(hasMedia || c.steps.length > 0 || c.head.assertions.length > 0 || errors.length > 0) && (
        <div className="space-y-2">
          {hasMedia && (
            <Disclosure summary="The deciding moment, videos and traces">
              {gif && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a GIF kept in the repository on GitHub */}
                  <img src={gif} alt={`The deciding moment: ${c.criterion}`} loading="lazy" className="h-auto w-full max-w-xl rounded-md border border-line" data-testid="ui-proof-gif" />
                </>
              )}
              <Media leg={c.head} side="this pull request" />
              <Media leg={c.base} side={baseName} />
            </Disclosure>
          )}
          {c.steps.length > 0 && (
            <Disclosure summary={`The scenario, ${c.steps.length} steps`}>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-secondary">
                {c.steps.map((s, k) => (
                  <li key={k} className="[overflow-wrap:anywhere]">{s.replace(/`/g, "")}</li>
                ))}
              </ol>
            </Disclosure>
          )}
          <AllFrames c={c} width={width} base={baseName} />
          {errors.length > 0 && (
            <Disclosure summary={`What the browser reported on this pull request, ${errors.length}`}>
              <ul className="space-y-1 text-data text-fg-secondary">
                {errors.map((e, k) => (
                  <li key={k} className="[overflow-wrap:anywhere]">{e}</li>
                ))}
              </ul>
            </Disclosure>
          )}
        </div>
      )}
    </li>
  );
}

const WIDTHS: { value: Width; label: string }[] = [
  { value: "desktop", label: "Desktop" },
  { value: "phone", label: "Phone" },
];

export function RunUiProofPanel({ proof }: { proof: RunUiProof | null | undefined }) {
  const [width, setWidth] = useState<Width>("desktop");
  // On a phone the phone-width frames are the readable ones.
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches) setWidth("phone");
  }, []);
  if (!proof || !proof.screen) return null;
  const check = CHECK[proof.conclusion] ?? CHECK.neutral;
  const baseName = proof.base_ref || "the base branch";
  const baseTitle = `Before: ${baseName} on ${proof.base_side.label}`;
  const headTitle = `After: this pull request on ${proof.head_side.label}`;
  const anyFrames = proof.criteria.some((c) => c.head.ran || c.base.ran);
  return (
    <section aria-labelledby="ui-proof-heading" className="space-y-3" data-testid="run-ui-proof" data-conclusion={proof.conclusion}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading id="ui-proof-heading">UI proof</SectionHeading>
        <Chip tone={check.tone} title={proof.required ? "This repository requires the UI proof" : "Neutral unless the repository turns on UI proof required"}>
          {check.label}
        </Chip>
      </div>
      <p className="text-sm text-fg" data-testid="ui-proof-title">
        {proof.title.replace(/`/g, "")}{" "}
        <span className="text-fg-muted">
          Checked on <span className="text-data">{proof.head.slice(0, 7)}</span>: this pull request on {proof.head_side.label},{" "}
          {proof.base_side.how === "none" ? `${baseName} not reached` : `${baseName} on ${proof.base_side.label}`}.
        </span>
      </p>
      {anyFrames && (
        <div role="group" aria-label="Frame width" className="inline-flex rounded-md border border-line bg-surface p-0.5" data-testid="ui-proof-width">
          {WIDTHS.map((w) => (
            <button
              key={w.value}
              type="button"
              aria-pressed={width === w.value}
              onClick={() => setWidth(w.value)}
              className={`min-h-8 rounded px-3 text-xs font-medium max-md:min-h-11 ${width === w.value ? "bg-hover text-fg" : "text-fg-muted hover:text-fg"} ${focusRing}`}
            >
              {w.label}
            </button>
          ))}
        </div>
      )}
      {proof.criteria.length > 0 && (
        <ol className="space-y-3">
          {proof.criteria.map((c, i) => (
            <Criterion key={`${i}-${c.criterion}`} c={c} i={i} width={width} baseName={baseName} baseTitle={baseTitle} headTitle={headTitle} />
          ))}
        </ol>
      )}
      <div className="rounded-lg border border-line bg-surface px-4 py-3" data-testid="ui-proof-unverified">
        <p className="text-sm font-medium text-fg">What couldn&apos;t be checked</p>
        {proof.unverified.length === 0 ? (
          <p className="mt-1 text-sm text-fg-muted">Nothing: every criterion ran on this pull request and on {baseName}, with every picture kept.</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm text-fg-muted">
            {proof.unverified.map((g, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
                <span className="text-fg-secondary">{g.what}:</span> {g.why}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
