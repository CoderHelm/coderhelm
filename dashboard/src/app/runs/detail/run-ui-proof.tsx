"use client";

// The UI proof of the run's pull request: the change clicked through in a
// real browser on the pull request and on its base, or an Expo app's on a
// simulator, by CoderHelm's own driver. The video comes first when there is one, with a button per check
// that jumps to it; then each criterion's verdict and its deciding frames
// before and after. When nothing could be checked and a person asked for a
// video, a look at the page on both sides stands in, with no result.
// A video or a picture that isn't there says why in its own place. What
// couldn't be checked is always said, and what the proof used. A browser's media are read once per proof, by addresses good
// for an hour, and deleted after a month; a simulator's frames are on GitHub
// and come with their address, as every frame does from a server on an
// earlier release.

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, errorStatus, type RunUiProof, type RunUiProofAssertion, type RunUiProofCriterion, type RunUiProofLeg, type RunUiProofLook } from "@/lib/api";
import { SectionHeading } from "@/components/page";
import { Chip, type Tone } from "@/components/list";
import { Disclosure } from "@/components/disclosure";
import { useToast } from "@/components/toast";
import { focusRing, smallSecondaryButton } from "@/components/ui";
import { formatTokens } from "@/lib/usage";

/** The frames shown: a browser's at one of two widths, or a simulator's only one. */
type Width = "desktop" | "phone" | "simulator";

interface Media {
  /** Each medium's address by its name; empty until they are read. */
  urls: Record<string, string>;
  failed: boolean;
  /** Deleted after a month: the results stay, without a picture. */
  gone: boolean;
}

const MediaContext = createContext<Media>({ urls: {}, failed: false, gone: false });

/** A medium's address: the one read for its name, or its own when it came with one. */
function useMedia(): (name: string) => string {
  const { urls, gone } = useContext(MediaContext);
  return (name) => {
    if (!name || gone) return "";
    const at = urls[name] ?? name;
    return at.startsWith("https://") ? at : "";
  };
}

const cut = (a: RunUiProofAssertion, width: Width) => (width === "phone" ? a.phone : a.desktop);
const whole = (a: RunUiProofAssertion, width: Width) => (width === "phone" ? a.phone_full : a.desktop_full);
const unticked = (s: string) => s.replace(/`/g, "");
/** The server's reason as one sentence of its own. */
const sentence = (s: string) => unticked(s).trim().replace(/^./, (c) => c.toUpperCase()).replace(/[^.!?]$/, "$&.");

/** Why a picture isn't there, said in its place. */
const noPicture = (why: string) => `No picture: ${unticked(why).replace(/\.$/, "")}.`;

/**
 * Whether the page says a line of the server's list where the picture or the
 * video would be. `film`: the criterion whose video is at the top. A picture
 * missing only from the whole page opened by a click has no such place.
 */
function saidInPlace(proof: RunUiProof, baseName: string, film: RunUiProofCriterion | undefined): (line: string) => boolean {
  const places: { starts: string[]; of: string; on: string; why: string }[] = [];
  const add = (c: RunUiProofCriterion, leg: RunUiProofLeg, on: string, filmed: boolean) => {
    if (filmed && !leg.video && leg.no_video) places.push({ starts: ["the video of ", "the recording of ", "no video of "].map((s) => `${s}"${c.criterion}"`), of: "", on, why: leg.no_video });
    for (const a of leg.assertions) {
      if (!a.dropped) continue;
      const of = a.says === c.criterion ? "" : `(${c.criterion})`;
      for (const w of ["desktop", "phone"] as const)
        if (!a[w]) places.push({ starts: [`the ${w} frame of "${a.says}"`, `the ${w} whole-page frame of "${a.says}"`], of, on, why: a.dropped });
      if (!a.desktop) places.push({ starts: [`the frame of "${a.says}"`], of: "", on, why: a.dropped });
    }
  };
  if (!proof.media_gone) {
    for (const c of proof.criteria) {
      if (!c.head.ran && !c.base.ran) continue;
      add(c, c.base, baseName, c === film);
      add(c, c.head, "this pull request", c === film);
    }
    if (proof.look) {
      // A look's picture stands in for its video only: beside a video none is missing.
      const c = { criterion: `The look at ${proof.look.page}` } as RunUiProofCriterion;
      if (!proof.look.base.video) add(c, proof.look.base, baseName, true);
      if (!proof.look.head.video) add(c, proof.look.head, "this pull request", true);
    }
  }
  return (line) => places.some((p) => p.starts.some((s) => line.startsWith(s)) && line.includes(p.of) && line.endsWith(` on ${p.on}: ${p.why}`));
}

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
  return { word: "couldn't be checked", className: "text-fg-muted" };
}

/**
 * What wasn't checked and that no criterion's card says: the server's own
 * lines, then each check without a result, with its reason. A card says its
 * verdict, why a side never ran when it shows the sides, and why a picture
 * or a video isn't there.
 */
function unsaid(proof: RunUiProof, baseName: string, film: RunUiProofCriterion | undefined): { what: string; why: string }[] {
  const plain = (t: string) => unticked(t).replace(/[.\s]+$/, "").toLowerCase();
  const said = (c: RunUiProofCriterion, why: string) => {
    const w = plain(why);
    const sides = (c.head.ran || c.base.ran) && !proof.media_gone ? [c.base, c.head].filter((l) => !l.skipped && !l.assertions.length).map((l) => plain(l.why)) : [];
    return !!w && (plain(c.verdict_text).includes(w) || sides.includes(w));
  };
  const inPlace = saidInPlace(proof, baseName, film);
  const out = proof.unverified.filter((g) => !inPlace(g.why) && !proof.criteria.some((c) => g.what.includes(c.criterion) && said(c, g.why)));
  const add = (what: string, why: string) => {
    if (!out.some((g) => plain(g.what).includes(plain(what)) && plain(g.why) === plain(why))) out.push({ what, why });
  };
  for (const c of proof.criteria)
    for (const [leg, where] of [[c.base, baseName], [c.head, "this pull request"]] as const) {
      if (leg.skipped) continue;
      if (!leg.assertions.length) {
        if (leg.why && !said(c, leg.why) && !out.some((g) => g.what.includes(c.criterion))) add(`"${c.criterion}" on ${where}`, leg.why);
        continue;
      }
      // Checks of one side with one reason are one line.
      const byWhy = new Map<string, string[]>();
      for (const a of leg.assertions) if (a.passed == null && !(a.error && said(c, a.error))) byWhy.set(a.error, [...(byWhy.get(a.error) ?? []), `"${a.says}"`]);
      for (const [why, says] of byWhy) add(`${says.join(", ")} on ${where}`, why || "it has no result");
    }
  return out;
}

/** The decisive assertion of a leg: its first failure, else its last. */
function decisive(leg: RunUiProofLeg): RunUiProofAssertion | undefined {
  return leg.assertions.find((a) => a.passed === false) ?? leg.assertions[leg.assertions.length - 1];
}

/** A simulator's whole screen, tall and narrow. */
const SCREEN = "h-auto max-h-[32rem] w-auto max-w-full rounded-md";

/** One frame, cut to its assertion, opening the whole page. */
function Frame({ a, width, alt }: { a: RunUiProofAssertion; width: Width; alt: string }) {
  const at = useMedia();
  const src = at(cut(a, width));
  const full = at(whole(a, width)) || src;
  if (!src) return null;
  return (
    <a href={full} target="_blank" rel="noopener noreferrer" className={`block rounded-md border border-line bg-canvas ${width === "simulator" ? "w-fit" : ""} ${focusRing}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a frame at its own address, shown as it is */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className={width === "simulator" ? SCREEN : width === "phone" ? "mx-auto h-auto w-full max-w-xs rounded-md" : "h-auto w-full rounded-md"}
        data-testid="ui-proof-frame"
        data-width={width}
      />
      <span className="sr-only"> (opens the whole page)</span>
    </a>
  );
}

/** One side's deciding frame, or one sentence on why there is none. */
function SideFrame({ title, leg, width, criterion, verdict }: { title: string; leg: RunUiProofLeg; width: Width; criterion: string; verdict: string }) {
  const at = useMedia();
  const { failed } = useContext(MediaContext);
  const a = decisive(leg);
  const named = !!a && !!cut(a, width);
  // The verdict right above may give the same reason.
  const hidden = a?.dropped && !named ? (unticked(verdict).includes(unticked(a.dropped)) ? "No picture was kept." : noPicture(a.dropped)) : "";
  const none = leg.why ? (unticked(verdict).includes(unticked(leg.why)) ? "No picture was kept." : sentence(leg.why)) : width === "simulator" ? "No picture was taken." : "No picture was taken at this width.";
  return (
    <figure className="min-w-0 space-y-2" data-testid="ui-proof-side">
      <figcaption className="text-xs font-medium text-fg-secondary">{title}</figcaption>
      {!leg.ran ? (
        <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">Not run{leg.why ? `: ${unticked(leg.why).replace(/\.$/, "")}` : ""}.</p>
      ) : a && at(cut(a, width)) ? (
        <>
          <Frame a={a} width={width} alt={`${title}: ${a.says} (${criterion})`} />
          <p className="text-xs text-fg-muted">
            {a.says}: <span className={result(a).className}>{result(a).word}</span>
          </p>
        </>
      ) : (
        <p className="text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="ui-proof-hidden">
          {hidden || (named ? (failed ? "This picture couldn't be loaded." : "Loading the picture…") : none)}
        </p>
      )}
    </figure>
  );
}

/** One side of a look at the page: its video, else its picture, and a sentence for what there isn't. Nothing here passed or failed. */
function LookSide({ title, leg, page }: { title: string; leg: RunUiProofLeg; page: string }) {
  const at = useMedia();
  const { failed } = useContext(MediaContext);
  const shown = leg.assertions.find((a) => a.desktop || a.desktop_full);
  const picture = at(shown?.desktop || shown?.desktop_full || "");
  const video = at(leg.video);
  const hidden = leg.assertions.find((a) => a.dropped)?.dropped ?? "";
  // Both can be missing, for one reason or for two.
  const missing = leg.video || !leg.no_video ? "" : hidden === leg.no_video ? `No video or picture of it: ${unticked(hidden).replace(/\.$/, "")}.` : `No video of it: ${unticked(leg.no_video).replace(/\.$/, "")}.${hidden && !picture ? ` ${noPicture(hidden)}` : ""}`;
  const why = leg.why
    ? sentence(leg.why)
    : missing
      ? missing
    : leg.skipped
      ? "Left out on purpose: only the pull request was opened."
      : !leg.ran
        ? "It wasn't opened."
        : hidden && !leg.video
          ? noPicture(hidden)
          : leg.video
            ? video ? "" : failed ? "This video couldn't be loaded." : "Loading the video…"
            : "No video of it was kept.";
  return (
    <figure className="min-w-0 space-y-2" data-testid="ui-proof-look-side">
      <figcaption className="text-xs font-medium text-fg-secondary">{title}</figcaption>
      {video ? (
        <video
          controls
          playsInline
          muted
          preload="metadata"
          src={video}
          poster={picture || undefined}
          className="aspect-[1280/872] w-full rounded-md border border-line bg-canvas"
          aria-label={`${title}: a look at ${page}`}
          data-testid="ui-proof-look-video"
        />
      ) : (
        picture && (
          <a href={picture} target="_blank" rel="noopener noreferrer" className={`block rounded-md border border-line bg-canvas ${focusRing}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a picture at its own address, shown as it is */}
            <img src={picture} alt={`${title}: ${page}`} loading="lazy" className="h-auto w-full rounded-md" data-testid="ui-proof-look-picture" />
            <span className="sr-only"> (opens the whole picture)</span>
          </a>
        )
      )}
      {why && !(video && !leg.why) && (
        <p className="text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="ui-proof-look-why">{why}</p>
      )}
    </figure>
  );
}

/** The changed page, before and after, when nothing on it could be checked. */
function Look({ look, baseTitle, headTitle }: { look: RunUiProofLook; baseTitle: string; headTitle: string }) {
  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface p-4" data-testid="ui-proof-look">
      <div className="space-y-1">
        <p className="text-sm font-medium text-fg [overflow-wrap:anywhere]">
          A look at the page
          {look.page && <span className="ml-2 text-data font-normal text-fg-muted">{look.page}</span>}
        </p>
        <p className="text-sm text-fg-muted">Nothing could be checked, so this only shows the page. It doesn&apos;t say whether the change works.</p>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <LookSide title={baseTitle} leg={look.base} page={look.page} />
        <LookSide title={headTitle} leg={look.head} page={look.page} />
      </div>
    </div>
  );
}

/** The filmed flow, before and after, with a button for each check. A side without its video says why under the other's, or alone when there is none. */
function Film({ c, baseName, keep }: { c: RunUiProofCriterion; baseName: string; keep?: ReactNode }) {
  const at = useMedia();
  const player = useRef<HTMLVideoElement>(null);
  const sides = [
    { key: "base", label: `Before, on ${baseName}`, leg: c.base },
    { key: "head", label: "After, on this pull request", leg: c.head },
  ].filter((s) => s.leg.video);
  const [picked, setPicked] = useState("head");
  const side = sides.find((s) => s.key === picked) ?? sides[sides.length - 1];
  const reasons = [
    { of: "before the change", leg: c.base },
    { of: "of this pull request", leg: c.head },
  ].flatMap(({ of, leg }) => (!leg.video && leg.no_video ? [{ of, why: unticked(leg.no_video).replace(/\.$/, "") }] : []));
  const missing = (reasons.length === 2 && reasons[0].why === reasons[1].why ? [{ of: "", why: reasons[0].why }] : reasons).map(({ of, why }) => (
    <p key={of} className="text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="ui-proof-no-video">
      There is no video{of && ` ${of}`}: {why}.
    </p>
  ));
  if (!side)
    return missing.length === 0 ? null : (
      <div className="space-y-1 rounded-lg border border-line bg-surface p-4" data-testid="ui-proof-film">
        <p className="text-sm font-medium text-fg [overflow-wrap:anywhere]">{c.criterion}</p>
        {missing}
      </div>
    );
  const src = at(side.leg.video);
  const jump = (secs: number) => {
    const v = player.current;
    if (!v) return;
    v.currentTime = secs;
    void v.play().catch(() => {});
  };
  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface p-4" data-testid="ui-proof-film">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-medium text-fg [overflow-wrap:anywhere]">{c.criterion}</p>
        {sides.length > 1 && (
          <div role="group" aria-label="Which video" className="inline-flex rounded-md border border-line bg-surface p-0.5">
            {sides.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={side.key === s.key}
                onClick={() => setPicked(s.key)}
                className={`min-h-8 rounded px-3 text-xs font-medium max-md:min-h-11 ${side.key === s.key ? "bg-hover text-fg" : "text-fg-muted hover:text-fg"} ${focusRing}`}
              >
                {s.key === "base" ? "Before" : "After"}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-2 lg:col-span-2">
          <video
            key={src}
            ref={player}
            controls
            playsInline
            muted
            preload="metadata"
            src={src || undefined}
            poster={at(decisive(side.leg)?.desktop_full ?? "") || undefined}
            className="aspect-[1280/872] w-full rounded-md border border-line bg-canvas"
            aria-label={`${side.label}: ${c.criterion}`}
            data-testid="ui-proof-video"
          />
          {missing}
        </div>
        <ol className="space-y-1" aria-label="What was checked">
          {side.leg.assertions.map((a, i) => {
            const r = result(a);
            const text = (
              <>
                <span className="block text-sm text-fg [overflow-wrap:anywhere]">{a.says}</span>
                <span className="block text-xs text-fg-muted">
                  <span className={r.className}>{r.word[0].toUpperCase() + r.word.slice(1)}</span>
                  {(a.film_at ?? 0) > 0 && ` at ${clock(a.film_at ?? 0)}`}
                </span>
              </>
            );
            return (
              <li key={i}>
                {(a.film_at ?? 0) > 0 ? (
                  <button type="button" onClick={() => jump(a.film_from ?? 0)} className={`w-full rounded-md px-3 py-2 text-left hover:bg-hover ${focusRing}`} data-testid="ui-proof-chapter">
                    {text}
                  </button>
                ) : (
                  <div className="px-3 py-2">{text}</div>
                )}
              </li>
            );
          })}
          {keep && <li className="px-3 pt-2">{keep}</li>}
        </ol>
      </div>
    </div>
  );
}

/** Asks the run to add the flow to its pull request as a test of the repository's own. */
function KeepAsTest({ c, runId }: { c: RunUiProofCriterion; runId: string }) {
  const { toast } = useToast();
  const [state, setState] = useState<"" | "busy" | "asked">("");
  const ask = async () => {
    setState("busy");
    const steps = c.steps.map((s, i) => `${i + 1}. ${s}`).join("\n");
    try {
      await api.messageRun(runId, `Add this flow to the pull request as an end-to-end test, in the test setup this repository already has: "${c.criterion}"\n${steps}`.slice(0, 4000));
      setState("asked");
      toast("CoderHelm adds the test to this pull request");
    } catch (e) {
      setState("");
      toast(e instanceof Error && e.message ? e.message : "Couldn't ask for the test. Try again.", "error");
    }
  };
  return (
    <button type="button" className={smallSecondaryButton} disabled={state !== ""} onClick={() => void ask()} data-testid="ui-proof-keep">
      {state === "asked" ? "Test asked for" : "Keep as a test"}
    </button>
  );
}

const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, "0")}`;

/** What the proof used, in plain words. */
export function proofUse(p: Pick<RunUiProof, "build_secs" | "tokens" | "bytes" | "kept_until" | "media_gone">): string {
  const used: string[] = [];
  if (p.build_secs) {
    const m = Math.max(1, Math.round(p.build_secs / 60));
    used.push(`${m} minute${m === 1 ? "" : "s"} in the sandbox`);
  }
  if (p.tokens) used.push(`${formatTokens(p.tokens)} tokens`);
  if (p.bytes && !p.media_gone) used.push(`${Math.max(0.1, p.bytes / 1e6).toFixed(1)} MB kept`);
  const out = used.length ? `Used ${used.join(", ")}.` : "";
  if (p.media_gone) return `${out} The pictures and videos were deleted after 30 days.`.trim();
  if (!p.kept_until) return out;
  const day = new Date(`${p.kept_until}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric" });
  return `${out} Pictures and videos are deleted on ${day}.`.trim();
}

function Traces({ c, baseName }: { c: RunUiProofCriterion; baseName: string }) {
  const at = useMedia();
  const links = [
    { name: "this pull request's", href: at(c.head.trace) },
    { name: `${baseName}'s`, href: at(c.base.trace) },
  ].filter((l) => l.href);
  if (!links.length) return null;
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map((l) => (
        <a key={l.name} href={l.href} download className={`text-info underline-offset-2 hover:underline ${focusRing}`} data-testid="ui-proof-trace">
          Download {l.name} trace
        </a>
      ))}
    </p>
  );
}

function AllFrames({ c, width, base: baseName }: { c: RunUiProofCriterion; width: Width; base: string }) {
  const { gone } = useContext(MediaContext);
  const frame = (a: RunUiProofAssertion, side: string, alt: string, said: string) =>
    a.dropped && !cut(a, width) ? (
      <p className="text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="ui-proof-frame-dropped">
        No picture {side}{a.dropped === said ? "" : `: ${unticked(a.dropped).replace(/\.$/, "")}`}.
      </p>
    ) : (
      <Frame a={a} width={width} alt={alt} />
    );
  const rows = c.head.assertions.map((a, i) => ({ head: a, base: c.base.skipped ? undefined : c.base.assertions[i] }));
  const both = rows.some((r) => r.base);
  if (rows.length === 0) return null;
  const count = `${rows.length} check${rows.length === 1 ? "" : "s"}`;
  return (
    <Disclosure summary={gone ? `What was checked, ${count}` : `Every frame, ${count}`}>
      {both && !gone && (
        <div className="hidden gap-3 text-xs font-medium text-fg-secondary md:grid md:grid-cols-2" aria-hidden="true">
          <span>Before: {baseName}</span>
          <span>After: this pull request</span>
        </div>
      )}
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
            {!gone && (
              <div className={`grid items-start gap-3 ${both ? "md:grid-cols-2" : ""}`}>
                {base ? frame(base, `on ${baseName}`, `${baseName}: ${base.says}`, head.error) : both ? <span /> : null}
                {frame(head, "on this pull request", `This pull request: ${head.says}`, head.error)}
              </div>
            )}
          </li>
        ))}
      </ol>
    </Disclosure>
  );
}

/** A GIF of the steps up to what was checked. */
function Moment({ src, criterion, width }: { src: string; criterion: string; width: Width }) {
  return (
    <figure className="min-w-0 space-y-2">
      <figcaption className="text-xs font-medium text-fg-secondary">The deciding moment</figcaption>
      {/* eslint-disable-next-line @next/next/no-img-element -- a GIF at its own address, shown as it is */}
      <img src={src} alt={`The deciding moment: ${criterion}`} loading="lazy" className={`border border-line bg-canvas ${width === "simulator" ? SCREEN : "h-auto w-full max-w-xl rounded-md"}`} data-testid="ui-proof-gif" />
    </figure>
  );
}

function Criterion({ c, i, recording, width, baseName, baseTitle, headTitle, alone }: { c: RunUiProofCriterion; recording: boolean; i: number; width: Width; baseName: string; baseTitle: string; headTitle: string; alone: boolean }) {
  const at = useMedia();
  const { gone } = useContext(MediaContext);
  const gif = at(c.head.gif);
  // Made for one person alone: what it found is said as it was, with nothing to follow.
  const v = recording ? { label: "Not checked yet", tone: "neutral" as Tone } : alone && c.verdict === "fails" ? { label: "Didn't work", tone: "danger" as Tone } : VERDICT[c.verdict] ?? { label: c.verdict, tone: "neutral" as Tone };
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
      <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">{unticked(c.verdict_text)}</p>
      {(c.head.ran || c.base.ran) && !gone && (
        <div className={`grid items-start gap-4 md:grid-cols-2 ${width === "simulator" ? "lg:grid-cols-3" : ""}`}>
          {!c.base.skipped && <SideFrame title={baseTitle} leg={c.base} width={width} criterion={c.criterion} verdict={c.verdict_text} />}
          <SideFrame title={c.base.skipped ? headTitle.replace("After: this", "This") : headTitle} leg={c.head} width={width} criterion={c.criterion} verdict={c.verdict_text} />
          {gif && <Moment src={gif} criterion={c.criterion} width={width} />}
        </div>
      )}
      {(c.steps.length > 0 || c.head.assertions.length > 0 || errors.length > 0) && (
        <div className="space-y-2">
          {c.steps.length > 0 && (
            <Disclosure summary={`The scenario, ${c.steps.length} steps`}>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-secondary">
                {c.steps.map((s, k) => (
                  <li key={k} className="[overflow-wrap:anywhere]">{unticked(s)}</li>
                ))}
              </ol>
            </Disclosure>
          )}
          <AllFrames c={c} width={width} base={baseName} />
          <Traces c={c} baseName={baseName} />
          {errors.length > 0 && (
            <Disclosure summary={`What the ${width === "simulator" ? "app" : "browser"} reported on this pull request, ${errors.length}`}>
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

const WIDTHS: { value: "desktop" | "phone"; label: string }[] = [
  { value: "desktop", label: "Desktop" },
  { value: "phone", label: "Phone" },
];

/** Asks for a video of this pull request alone. */
function AskVideo({ runId, onAsked }: { runId: string; onAsked?: () => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    setBusy(true);
    try {
      await api.askUiProofVideo(runId);
      toast("CoderHelm records it once the other checks are done");
      onAsked?.();
    } catch (e) {
      // A server on an earlier release has nothing to ask.
      const why = errorStatus(e) === 404 ? "This CoderHelm needs an update before it can record a video." : e instanceof Error ? unticked(e.message) : "";
      toast(why || "Couldn't ask for the video. Try again.", "error");
    }
    setBusy(false);
  };
  return (
    <button type="button" className={`${smallSecondaryButton} whitespace-nowrap`} disabled={busy} onClick={() => void ask()} data-testid="ui-proof-ask">
      Record a video
    </button>
  );
}

/**
 * The panel. `canAsk`: the person may ask for a video of this pull request
 * (it is open and changes what people see); without a proof the panel is
 * then one line with that button, and nothing at all otherwise.
 */
export function RunUiProofPanel({ proof, runId, canAsk = false, onAsked }: { proof: RunUiProof | null | undefined; runId: string; canAsk?: boolean; onAsked?: () => void }) {
  const [picked, setPicked] = useState<"desktop" | "phone">("desktop");
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  // On a phone the phone-width frames are the readable ones.
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches) setPicked("phone");
  }, []);
  // Once per proof: the page asks for the run again and again, and a new
  // address would start the video over.
  const made = proof && proof.kept_until && !proof.media_gone && !proof.recording ? `${proof.made_on}/${proof.kept_until}/${proof.video}` : "";
  useEffect(() => {
    if (!made) return;
    let live = true;
    setFailed(false);
    api
      .getUiProofMedia(runId)
      .then((m) => live && setUrls(m.urls))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [runId, made]);
  const waits = proof?.waits_for ? ` It waits for ${proof.waits_for}.` : "";
  const asked = `A video was asked for. CoderHelm records it once the other checks on this pull request are done.${waits}`;
  // Asked for over a proof that is there, the proof stays until the video is made.
  if (!proof || (proof.video_asked && proof.criteria.length === 0 && !proof.look)) {
    if (!proof && !canAsk) return null;
    return (
      <section id="ui-proof" aria-labelledby="ui-proof-heading" className="space-y-3" data-testid="run-ui-proof-ask">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeading id="ui-proof-heading">UI proof</SectionHeading>
          {!proof && <AskVideo runId={runId} onAsked={onAsked} />}
        </div>
        <p className="text-sm text-fg-muted">
          {proof
            ? asked
            : "None was made for this pull request. You can have it clicked through and recorded."}
        </p>
      </section>
    );
  }
  if (!proof.screen) return null;
  const check = CHECK[proof.conclusion] ?? CHECK.neutral;
  const baseName = proof.base_ref || "the base branch";
  const on = (side: RunUiProof["head_side"]) => (side.label && side.how !== "none" ? ` on ${side.label}` : "");
  const baseTitle = `Before: ${baseName}${on(proof.base_side)}`;
  const headTitle = `After: this pull request${on(proof.head_side)}`;
  const simulator = proof.head_side.how === "simulator" || proof.base_side.how === "simulator";
  const width: Width = simulator ? "simulator" : picked;
  // Only the pull request was proved, on purpose: the base isn't spoken of.
  const headOnly = proof.criteria.length > 0 && proof.criteria.every((c) => c.base.skipped);
  const anyFrames = proof.criteria.some((c) => c.head.ran || c.base.ran) && !proof.media_gone;
  const look = proof.media_gone ? null : proof.look ?? null;
  // Nothing was checked in a look: the page was opened.
  const opened = !!proof.look && proof.criteria.every((c) => c.verdict === "unverified");
  const skippedWhy = headOnly ? proof.criteria.find((c) => c.base.why)?.base.why : "";
  const film = proof.media_gone ? undefined : proof.criteria.find((c) => c.head.video || c.base.video) ?? proof.criteria.find((c) => c.head.no_video || c.base.no_video);
  // A held merge can be tried again on the same commit, also where videos are on.
  const held = !!proof.required && proof.conclusion === "failure";
  // Nothing made yet: one line, and whether the merge is held for it.
  const waiting = !proof.recording && proof.criteria.length === 0 && !proof.look && waits;
  if (proof.limit || waiting)
    return (
      <section id="ui-proof" aria-labelledby="ui-proof-heading" className="space-y-3" data-testid="run-ui-proof">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeading id="ui-proof-heading">UI proof</SectionHeading>
          {proof.required && <Chip tone={check.tone} title="This repository requires the UI proof">{check.label}</Chip>}
        </div>
        <p className="text-sm text-fg-muted" data-testid={proof.limit ? "ui-proof-limit" : "ui-proof-waits"}>
          {proof.limit ? `Nothing was made: ${proof.limit}.` : `None was made yet.${waits}`}
          {proof.required ? " This repository requires the UI proof to merge." : ""}
        </p>
      </section>
    );
  const same = proof.made_on && proof.made_on !== proof.head ? `, and the screens are the same on ${proof.head.slice(0, 7)}` : "";
  const gaps = unsaid(proof, baseName, film);
  const kept = !proof.media_gone && !proof.criteria.some((c) => [...c.head.assertions, ...c.base.assertions].some((a) => a.dropped));
  const allRan = proof.criteria.length > 0 && proof.unverified.length === 0 && gaps.length === 0 && proof.criteria.every((c) => [c.head, c.base].every((l) => l.skipped || (l.ran && l.assertions.length > 0)));
  const nothing = proof.criteria.length === 0 && gaps.length === 0 && (!!proof.why || !proof.look);
  return (
    <MediaContext.Provider value={{ urls, failed, gone: !!proof.media_gone }}>
    <section id="ui-proof" aria-labelledby="ui-proof-heading" className="space-y-3" data-testid="run-ui-proof" data-conclusion={proof.conclusion}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading id="ui-proof-heading">UI proof</SectionHeading>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {canAsk && (proof.video === false || held) && !proof.video_asked && !proof.recording && !simulator && <AskVideo runId={runId} onAsked={onAsked} />}
          <Chip tone={check.tone} title={proof.required ? "This repository requires the UI proof" : "Neutral unless the repository turns on UI proof required"}>
            {check.label}
          </Chip>
        </div>
      </div>
      <p className="text-sm text-fg" data-testid="ui-proof-title">
        {unticked(proof.title).replace(/[^.!?]$/, "$&.")}{" "}
        <span className="text-fg-muted">
          {proof.recording ? (
            "These are the steps, written before anything ran."
          ) : (
            <>
              {opened ? "Opened" : "Checked"} on <span className="text-data">{(proof.made_on || proof.head).slice(0, 7)}</span>
              {same}: this pull request{on(proof.head_side) || " not reached"}
              {headOnly ? "" : proof.base_side.how === "none" ? `, ${baseName} not reached` : `, ${baseName} on ${proof.base_side.label}`}.
            </>
          )}
        </span>
      </p>
      {proof.alone && !proof.recording && (
        <p className="text-sm text-fg-muted" data-testid="ui-proof-alone">
          UI proof is off for this repository and a person asked for this video. It only shows what CoderHelm found: it starts no work and holds no merge.
        </p>
      )}
      {headOnly && !proof.recording && (
        <p className="text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="ui-proof-skipped">
          {skippedWhy ? sentence(skippedWhy) : "Only the pull request was opened: this repository doesn't compare it with the version it replaces."}
        </p>
      )}
      {proof.video_asked && <p className="text-sm text-fg-muted" data-testid="ui-proof-asked">{asked}</p>}
      {!proof.video_asked && waits && <p className="text-sm text-fg-muted" data-testid="ui-proof-waits">A newer commit has no proof yet.{waits}</p>}
      {proof.not_made && !proof.video_asked && <p className="text-sm text-fg-muted" data-testid="ui-proof-not-made">The video that was asked for wasn&apos;t made: {unticked(proof.not_made)}. This is the proof made before.</p>}
      {failed && <p className="text-sm text-bad">Couldn&apos;t load the pictures. Open the page again to try.</p>}
      {look && <Look look={look} baseTitle={baseTitle} headTitle={headTitle} />}
      {film && <Film c={film} baseName={baseName} keep={canAsk && film.head.assertions.length > 0 && film.head.assertions.every((a) => a.passed) ? <KeepAsTest c={film} runId={runId} /> : undefined} />}
      {anyFrames && !simulator && (
        <div role="group" aria-label="Frame width" className="inline-flex rounded-md border border-line bg-surface p-0.5" data-testid="ui-proof-width">
          {WIDTHS.map((w) => (
            <button
              key={w.value}
              type="button"
              aria-pressed={picked === w.value}
              onClick={() => setPicked(w.value)}
              className={`min-h-8 rounded px-3 text-xs font-medium max-md:min-h-11 ${picked === w.value ? "bg-hover text-fg" : "text-fg-muted hover:text-fg"} ${focusRing}`}
            >
              {w.label}
            </button>
          ))}
        </div>
      )}
      {proof.criteria.length > 0 && (
        <ol className="space-y-3">
          {proof.criteria.map((c, i) => (
            <Criterion key={`${i}-${c.criterion}`} c={c} i={i} recording={!!proof.recording} width={width} baseName={baseName} baseTitle={baseTitle} headTitle={headTitle} alone={!!proof.alone} />
          ))}
        </ol>
      )}
      {!proof.recording && (gaps.length > 0 || allRan || nothing) && (
        <div className="rounded-lg border border-line bg-surface px-4 py-3" data-testid="ui-proof-unverified">
          <p className="text-sm font-medium text-fg">What couldn&apos;t be checked</p>
          {nothing ? (
            <p className="mt-1 text-sm text-fg-muted [overflow-wrap:anywhere]">{proof.why ? sentence(proof.why) : "There was nothing on the page to check."}</p>
          ) : allRan ? (
            <p className="mt-1 text-sm text-fg-muted">Nothing: every criterion ran on this pull request{headOnly ? "" : ` and on ${baseName}`}{kept ? ", with every picture kept" : ""}.</p>
          ) : (
            <ul className="mt-1 space-y-1 text-sm text-fg-muted">
              {gaps.map((g, i) => (
                <li key={i} className="[overflow-wrap:anywhere]">
                  <span className="text-fg-secondary">{unticked(g.what)}:</span> {unticked(g.why).replace(/[^.!?]$/, "$&.")}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!proof.recording && proofUse(proof) && (
        <p className="text-xs text-fg-muted" data-testid="ui-proof-use">{proofUse(proof)}</p>
      )}
    </section>
    </MediaContext.Provider>
  );
}
