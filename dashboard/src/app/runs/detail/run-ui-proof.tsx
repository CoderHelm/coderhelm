"use client";

// The UI proof of the run's pull request head: each acceptance criterion
// clicked through in a real browser on the head and on the base, by
// CoderHelm's own driver. Per criterion its verdict, the decisive frames of
// both sides, the video and GIF, the trace to download, and every frame at
// desktop and phone width; then what wasn't verified and why, always. The
// media live on CoderHelm's private screenshots ref in the repository, so
// they open only for people who can read it.

import type { RunUiProof, RunUiProofAssertion, RunUiProofCriterion, RunUiProofLeg } from "@/lib/api";
import { SectionHeading } from "@/components/page";
import { Chip, type Tone } from "@/components/list";
import { Disclosure } from "@/components/disclosure";
import { focusRing } from "@/components/ui";

/** Only an https address is followed or shown. */
const safe = (u: string) => (u.startsWith("https://") ? u : "");

const VERDICT: Record<string, { label: string; tone: Tone }> = {
  shown: { label: "Shown", tone: "success" },
  already_true: { label: "True before too", tone: "info" },
  head_only: { label: "Passes on the head", tone: "success" },
  fails: { label: "Fails on the head", tone: "danger" },
  unverified: { label: "Not verified", tone: "waiting" },
};

const CHECK: Record<string, { label: string; tone: Tone }> = {
  neutral: { label: "Check: neutral", tone: "neutral" },
  success: { label: "Check: passing", tone: "success" },
  failure: { label: "Check: failing", tone: "danger" },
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

function Frame({ src, alt, phone }: { src: string; alt: string; phone?: boolean }) {
  const url = safe(src);
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`block rounded-md border border-line ${phone ? "shrink-0" : "min-w-0 max-w-md flex-1 basis-48"} ${focusRing}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a frame kept in the repository on GitHub, shown as it is */}
      <img
        src={url}
        alt={alt}
        loading="lazy"
        className={phone ? "h-auto w-24 rounded-md sm:w-28" : "h-auto w-full rounded-md"}
        data-testid="ui-proof-frame"
        data-width={phone ? "phone" : "desktop"}
      />
    </a>
  );
}

/** One side's decisive frames, or why there are none. */
function SideFrames({ title, leg, criterion }: { title: string; leg: RunUiProofLeg; criterion: string }) {
  const a = decisive(leg);
  return (
    <figure className="min-w-0 space-y-2" data-testid="ui-proof-side">
      <figcaption className="text-xs font-medium text-fg-secondary">{title}</figcaption>
      {!leg.ran ? (
        <p className="text-sm text-fg-muted">Not run{leg.why ? `: ${leg.why.replace(/\.$/, "")}` : ""}.</p>
      ) : a && (safe(a.desktop) || safe(a.phone)) ? (
        <div className="flex items-start gap-3">
          <Frame src={a.desktop} alt={`${title}: ${a.says} (${criterion}), desktop width`} />
          <Frame src={a.phone} alt={`${title}: ${a.says} (${criterion}), phone width`} phone />
        </div>
      ) : (
        <p className="text-sm text-fg-muted">No frame was kept.</p>
      )}
    </figure>
  );
}

function Media({ leg, side }: { leg: RunUiProofLeg; side: string }) {
  const video = safe(leg.video);
  const trace = safe(leg.trace);
  if (!video && !trace) return null;
  return (
    <div className="space-y-2">
      {video && (
        <video
          controls
          preload="metadata"
          src={video}
          className="w-full max-w-xl rounded-md border border-line bg-canvas"
          aria-label={`Video of the scenario on the ${side}`}
          data-testid="ui-proof-video"
        />
      )}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {video && (
          <a href={video} download className={`text-info underline-offset-2 hover:underline ${focusRing}`}>
            Download the {side}&apos;s video
          </a>
        )}
        {trace && (
          <a href={trace} download className={`text-info underline-offset-2 hover:underline ${focusRing}`} data-testid="ui-proof-trace">
            Download the {side}&apos;s trace
          </a>
        )}
      </p>
    </div>
  );
}

function AllFrames({ c }: { c: RunUiProofCriterion }) {
  const rows = c.head.assertions.map((a, i) => ({ head: a, base: c.base.assertions[i] }));
  if (rows.length === 0) return null;
  return (
    <Disclosure summary={`Every frame, ${rows.length} assertion${rows.length === 1 ? "" : "s"}`}>
      <ol className="space-y-4">
        {rows.map(({ head, base }, i) => (
          <li key={i} className="space-y-2" data-testid="ui-proof-assertion">
            <p className="text-sm text-fg">
              {i + 1}. {head.says}{" "}
              <span className={result(head).className}>head {result(head).word}</span>
              {base ? (
                <>
                  , <span className={result(base).className}>base {result(base).word}</span>
                </>
              ) : null}
            </p>
            {head.error && <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">{head.error}</p>}
            <div className="flex flex-wrap items-start gap-3">
              <Frame src={head.desktop} alt={`Head: ${head.says}, desktop width`} />
              <Frame src={head.phone} alt={`Head: ${head.says}, phone width`} phone />
              {base && <Frame src={base.desktop} alt={`Base: ${base.says}, desktop width`} />}
              {base && <Frame src={base.phone} alt={`Base: ${base.says}, phone width`} phone />}
            </div>
          </li>
        ))}
      </ol>
    </Disclosure>
  );
}

function Criterion({ c, i, baseTitle, headTitle }: { c: RunUiProofCriterion; i: number; baseTitle: string; headTitle: string }) {
  const v = VERDICT[c.verdict] ?? { label: c.verdict, tone: "neutral" as Tone };
  const gif = safe(c.head.gif);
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
        <div className="grid gap-4 md:grid-cols-2">
          <SideFrames title={baseTitle} leg={c.base} criterion={c.criterion} />
          <SideFrames title={headTitle} leg={c.head} criterion={c.criterion} />
        </div>
      )}
      {gif && (
        <figure className="space-y-1">
          <figcaption className="text-xs font-medium text-fg-secondary">The decisive moment on the head</figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element -- a GIF kept in the repository on GitHub */}
          <img src={gif} alt={`The decisive moment: ${c.criterion}`} loading="lazy" className="h-auto w-full max-w-xl rounded-md border border-line" data-testid="ui-proof-gif" />
        </figure>
      )}
      {(safe(c.head.video) || safe(c.head.trace) || safe(c.base.video) || safe(c.base.trace)) && (
        <Disclosure summary="Videos and traces">
          <Media leg={c.head} side="head" />
          <Media leg={c.base} side="base" />
        </Disclosure>
      )}
      {c.steps.length > 0 && (
        <Disclosure summary={`The scenario, ${c.steps.length} steps`}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-secondary">
            {c.steps.map((s, k) => (
              <li key={k} className="[overflow-wrap:anywhere]">{s}</li>
            ))}
          </ol>
        </Disclosure>
      )}
      <AllFrames c={c} />
      {errors.length > 0 && (
        <Disclosure summary={`What the browser reported on the head, ${errors.length}`}>
          <ul className="space-y-1 text-data text-fg-secondary">
            {errors.map((e, k) => (
              <li key={k} className="[overflow-wrap:anywhere]">{e}</li>
            ))}
          </ul>
        </Disclosure>
      )}
    </li>
  );
}

export function RunUiProofPanel({ proof }: { proof: RunUiProof | null | undefined }) {
  if (!proof || !proof.screen) return null;
  const check = CHECK[proof.conclusion] ?? CHECK.neutral;
  const base = proof.base_ref ? `\`${proof.base_ref}\`` : "the base";
  const baseTitle = `Before: ${proof.base_ref || "base"} on ${proof.base_side.label}`;
  const headTitle = `After: this pull request on ${proof.head_side.label}`;
  return (
    <section aria-labelledby="ui-proof-heading" className="space-y-3" data-testid="run-ui-proof" data-conclusion={proof.conclusion}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading id="ui-proof-heading">UI proof</SectionHeading>
        <Chip tone={check.tone} title={proof.required ? "This repository requires the UI proof" : "Neutral unless the repository turns on UI proof required"}>
          {check.label}
        </Chip>
      </div>
      <p className="text-sm text-fg" data-testid="ui-proof-title">
        {proof.title}.{" "}
        <span className="text-fg-muted">
          On <span className="text-data">{proof.head.slice(0, 7)}</span>: the head on {proof.head_side.label},{" "}
          {proof.base_side.how === "none" ? "no base" : `${base.replace(/`/g, "")} on ${proof.base_side.label}`}.
        </span>
      </p>
      {proof.criteria.length > 0 && (
        <ol className="space-y-3">
          {proof.criteria.map((c, i) => (
            <Criterion key={`${i}-${c.criterion}`} c={c} i={i} baseTitle={baseTitle} headTitle={headTitle} />
          ))}
        </ol>
      )}
      <div className="rounded-lg border border-line bg-surface px-4 py-3" data-testid="ui-proof-unverified">
        <p className="text-sm font-medium text-fg">Not verified</p>
        {proof.unverified.length === 0 ? (
          <p className="mt-1 text-sm text-fg-muted">Nothing: every criterion ran on both sides with every frame kept.</p>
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
