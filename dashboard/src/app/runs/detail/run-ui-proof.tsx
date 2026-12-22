"use client";

// The UI proof of the run's pull request: the change clicked through in a
// real browser on the pull request and on its base, by CoderHelm's own
// driver. The video comes first when there is one, with a button per check
// that jumps to it; then each criterion's verdict and its deciding frames
// before and after. What couldn't be checked is always said, and what the
// proof used. The media are read once per proof, by addresses good for an
// hour, and deleted after a month.

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, type RunUiProof, type RunUiProofAssertion, type RunUiProofCriterion, type RunUiProofLeg } from "@/lib/api";
import { SectionHeading } from "@/components/page";
import { Chip, type Tone } from "@/components/list";
import { Disclosure } from "@/components/disclosure";
import { useToast } from "@/components/toast";
import { focusRing, smallSecondaryButton } from "@/components/ui";
import { formatTokens } from "@/lib/usage";

type Width = "desktop" | "phone";

/** Each medium's address by its name; empty until they are read. */
const Media = createContext<Record<string, string>>({});

function useMedia(): (name: string) => string {
  const urls = useContext(Media);
  return (name) => (name && urls[name]?.startsWith("https://") ? urls[name] : "");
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

/** The decisive assertion of a leg: its first failure, else its last. */
function decisive(leg: RunUiProofLeg): RunUiProofAssertion | undefined {
  return leg.assertions.find((a) => a.passed === false) ?? leg.assertions[leg.assertions.length - 1];
}

/** One frame, cut to its assertion, opening the whole page. */
function Frame({ a, width, alt }: { a: RunUiProofAssertion; width: Width; alt: string }) {
  const at = useMedia();
  const src = at(width === "phone" ? a.phone : a.desktop);
  const full = at(width === "phone" ? a.phone_full : a.desktop_full) || src;
  if (!src) return null;
  return (
    <a href={full} target="_blank" rel="noopener noreferrer" className={`block rounded-md border border-line bg-canvas ${focusRing}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private frame at a signed address, shown as it is */}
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
  const at = useMedia();
  const a = decisive(leg);
  const hidden = a?.dropped ? `Hidden: ${a.dropped.replace(/\.$/, "")}.` : "";
  return (
    <figure className="min-w-0 space-y-2" data-testid="ui-proof-side">
      <figcaption className="text-xs font-medium text-fg-secondary">{title}</figcaption>
      {!leg.ran ? (
        <p className="text-sm text-fg-muted">Not run{leg.why ? `: ${leg.why.replace(/\.$/, "")}` : ""}.</p>
      ) : a && at(width === "phone" ? a.phone : a.desktop) ? (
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

/** The filmed flow, before and after, with a button for each check. */
function Film({ c, baseName, keep }: { c: RunUiProofCriterion; baseName: string; keep?: ReactNode }) {
  const at = useMedia();
  const player = useRef<HTMLVideoElement>(null);
  const sides = [
    { key: "base", label: `Before, on ${baseName}`, leg: c.base },
    { key: "head", label: "After, on this pull request", leg: c.head },
  ].filter((s) => s.leg.video);
  const [picked, setPicked] = useState("head");
  const side = sides.find((s) => s.key === picked) ?? sides[sides.length - 1];
  if (!side) return null;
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
        <video
          key={src}
          ref={player}
          controls
          playsInline
          muted
          preload="metadata"
          src={src || undefined}
          poster={at(decisive(side.leg)?.desktop_full ?? "") || undefined}
          className="aspect-[1280/872] w-full rounded-md border border-line bg-canvas lg:col-span-2"
          aria-label={`${side.label}: ${c.criterion}`}
          data-testid="ui-proof-video"
        />
        <ol className="space-y-1" aria-label="What was checked">
          {side.leg.assertions.map((a, i) => {
            const r = result(a);
            const text = (
              <>
                <span className="block text-sm text-fg [overflow-wrap:anywhere]">{a.says}</span>
                <span className="block text-xs text-fg-muted">
                  <span className={r.className}>{r.word[0].toUpperCase() + r.word.slice(1)}</span>
                  {a.film_at > 0 && ` at ${clock(a.film_at)}`}
                </span>
              </>
            );
            return (
              <li key={i}>
                {a.film_at > 0 ? (
                  <button type="button" onClick={() => jump(a.film_from)} className={`w-full rounded-md px-3 py-2 text-left hover:bg-hover ${focusRing}`} data-testid="ui-proof-chapter">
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
  if (p.build_secs > 0) {
    const m = Math.max(1, Math.round(p.build_secs / 60));
    used.push(`${m} minute${m === 1 ? "" : "s"} in the sandbox`);
  }
  if (p.tokens > 0) used.push(`${formatTokens(p.tokens)} tokens`);
  if (p.bytes > 0) used.push(`${Math.max(0.1, p.bytes / 1e6).toFixed(1)} MB kept`);
  const out = used.length ? `Used ${used.join(", ")}.` : "";
  if (p.media_gone) return `${out} The pictures and videos were deleted after a month.`.trim();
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
      {(c.steps.length > 0 || c.head.assertions.length > 0 || errors.length > 0) && (
        <div className="space-y-2">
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
          <Traces c={c} baseName={baseName} />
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

/** Asks for a video of this pull request alone. */
function AskVideo({ runId, onAsked }: { runId: string; onAsked?: () => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    setBusy(true);
    try {
      await api.askUiProofVideo(runId);
      toast("CoderHelm records it once the checks are green");
      onAsked?.();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't ask for the video. Try again.", "error");
    }
    setBusy(false);
  };
  return (
    <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => void ask()} data-testid="ui-proof-ask">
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
  const [width, setWidth] = useState<Width>("desktop");
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  // On a phone the phone-width frames are the readable ones.
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches) setWidth("phone");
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
  if (!proof || proof.video_asked) {
    if (!proof && !canAsk) return null;
    return (
      <section id="ui-proof" aria-labelledby="ui-proof-heading" className="space-y-3" data-testid="run-ui-proof-ask">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeading id="ui-proof-heading">UI proof</SectionHeading>
          {!proof && <AskVideo runId={runId} onAsked={onAsked} />}
        </div>
        <p className="text-sm text-fg-muted">
          {proof
            ? "A video was asked for. CoderHelm records it once the checks on this pull request are green."
            : "Off for this repository. You can have this one pull request clicked through and recorded."}
        </p>
      </section>
    );
  }
  if (!proof.screen) return null;
  const check = CHECK[proof.conclusion] ?? CHECK.neutral;
  const baseName = proof.base_ref || "the base branch";
  const baseTitle = `Before: ${baseName} on ${proof.base_side.label}`;
  const headTitle = `After: this pull request on ${proof.head_side.label}`;
  const anyFrames = proof.criteria.some((c) => c.head.ran || c.base.ran) && !proof.media_gone;
  const film = proof.media_gone ? undefined : proof.criteria.find((c) => c.head.video || c.base.video);
  if (proof.limit)
    return (
      <section id="ui-proof" aria-labelledby="ui-proof-heading" className="space-y-3" data-testid="run-ui-proof">
        <SectionHeading id="ui-proof-heading">UI proof</SectionHeading>
        <p className="text-sm text-fg-muted" data-testid="ui-proof-limit">
          Nothing was made: {proof.limit}.
        </p>
      </section>
    );
  const same = proof.made_on && proof.made_on !== proof.head ? `, and the screens are the same on ${proof.head.slice(0, 7)}` : "";
  return (
    <Media.Provider value={urls}>
    <section id="ui-proof" aria-labelledby="ui-proof-heading" className="space-y-3" data-testid="run-ui-proof" data-conclusion={proof.conclusion}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading id="ui-proof-heading">UI proof</SectionHeading>
        <div className="flex items-center gap-2">
          {canAsk && !proof.video && !proof.recording && <AskVideo runId={runId} onAsked={onAsked} />}
          <Chip tone={check.tone} title={proof.required ? "This repository requires the UI proof" : "Neutral unless the repository turns on UI proof required"}>
            {check.label}
          </Chip>
        </div>
      </div>
      <p className="text-sm text-fg" data-testid="ui-proof-title">
        {proof.title.replace(/`/g, "")}{" "}
        <span className="text-fg-muted">
          {proof.recording ? (
            "These are the steps, written before anything ran."
          ) : (
            <>
              Checked on <span className="text-data">{(proof.made_on || proof.head).slice(0, 7)}</span>
              {same}: this pull request on {proof.head_side.label},{" "}
              {proof.base_side.how === "none" ? `${baseName} not reached` : `${baseName} on ${proof.base_side.label}`}.
            </>
          )}
        </span>
      </p>
      {failed && <p className="text-sm text-bad">Couldn&apos;t load the pictures. Open the page again to try.</p>}
      {film && <Film c={film} baseName={baseName} keep={canAsk && film.head.assertions.length > 0 && film.head.assertions.every((a) => a.passed) ? <KeepAsTest c={film} runId={runId} /> : undefined} />}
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
      {!proof.recording && <div className="rounded-lg border border-line bg-surface px-4 py-3" data-testid="ui-proof-unverified">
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
      </div>}
      {!proof.recording && proofUse(proof) && (
        <p className="text-xs text-fg-muted" data-testid="ui-proof-use">{proofUse(proof)}</p>
      )}
    </section>
    </Media.Provider>
  );
}
