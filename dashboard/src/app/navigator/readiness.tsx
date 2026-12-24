"use client";

// Whether a ticket is ready for work, and the plan attached to it.
//
// The card's chip and the summary line read the sprint's verdicts
// (lib/readiness.ts); the drawer's Ready for work section reads one ticket,
// with its comments, and holds the plan's actions: Plan it with CoderHelm,
// Upload or paste, Plan it in Claude, Link a plan, and Split it. Plan text is
// shown as text: it was written outside CoderHelm.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, ModalCancel } from "@/components/modal";
import { Skeleton } from "@/components/skeleton";
import { Time } from "@/components/list/time";
import { CopyLine } from "@/components/local/parts";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import {
  conflict,
  fileBase64,
  MAX_UPLOAD,
  notServed,
  PLAN_TOKENS_EACH,
  readinessApi,
  readsAsText,
  sourceWords,
  tokensWords,
  verdictCount,
  verdictLabel,
  verdictTone,
  VERDICTS,
  type AttachBody,
  type PlanHead,
  type ReadyRules,
  type ReadyTicket,
  type SprintReadiness,
  type TicketReadiness,
  type Verdict,
} from "@/lib/readiness";
import { limitRefusal, ticketsApi } from "@/lib/tickets";

// ── The card's chip ────────────────────────────────────────────────────

export function ReadinessChip({ r, withReason = true }: { r: ReadyTicket; withReason?: boolean }) {
  if (!r.verdict) return null;
  const first = r.reasons[0]?.text;
  return (
    <>
      <span className={`rounded-sm border px-1.5 text-xs ${verdictTone(r.verdict)}`} data-testid="navigator-ready" data-verdict={r.verdict}>
        {verdictLabel(r.verdict)}
      </span>
      {withReason && first && (
        <span className="block w-full text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="navigator-ready-why">
          {first.replace(/\.$/, "")}
        </span>
      )}
    </>
  );
}

// ── The summary line ───────────────────────────────────────────────────

/** "2 ready · 3 need a plan · 1 too big", each a filter, with the bulk plan and the rules. */
export function ReadySummary({ ready, show, onShow, onPlanAll, onRules }: { ready: SprintReadiness; show: string; onShow: (v: Verdict | "") => void; onPlanAll: () => void; onRules: () => void }) {
  const parts = VERDICTS.filter((v) => (ready.counts[v] ?? 0) > 0);
  const toPlan = (ready.counts.needs_plan ?? 0) + (ready.counts.too_big ?? 0);
  if (parts.length === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm" data-testid="navigator-ready-summary">
      <span className="text-fg-muted">Not started:</span>
      {parts.map((v, i) => (
        <span key={v} className="inline-flex items-center gap-3">
          {i > 0 && <span aria-hidden="true" className="text-fg-muted">·</span>}
          <button
            type="button"
            aria-pressed={show === v}
            onClick={() => onShow(show === v ? "" : v)}
            data-testid="navigator-ready-count"
            data-verdict={v}
            className={`rounded underline-offset-4 ${show === v ? "font-medium text-fg-strong underline" : "text-fg-secondary underline decoration-line-strong hover:text-fg"} ${focusRing}`}
          >
            {verdictCount(v, ready.counts[v])}
          </button>
        </span>
      ))}
      <span className="ml-auto flex flex-wrap gap-2">
        {toPlan > 0 && (
          <button type="button" onClick={onPlanAll} className={buttonClass("secondary", "sm")} data-testid="navigator-plan-all">
            Plan all that need it
          </button>
        )}
        <button type="button" onClick={onRules} className={buttonClass("ghost", "sm")} data-testid="navigator-ready-rules">
          Ready rules
        </button>
      </span>
      {ready.note && <span className="w-full text-xs text-fg-muted">{ready.note}</span>}
    </div>
  );
}

// ── The drawer's section ───────────────────────────────────────────────

function Heading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3 id={id} className="text-xs font-medium text-fg-muted">
      {children}
    </h3>
  );
}

const POLL_MS = 4000;
const POLL_FOR_MS = 6 * 60 * 1000;

type Sheet = null | "attach" | "split" | "view";

/** Ready for work: the verdict, its reasons, the plan and what to do about it. */
export function ReadySection({ ticketKey, open, onChanged }: { ticketKey: string; open: boolean; onChanged: () => void }) {
  const { toast } = useToast();
  const [r, setR] = useState<TicketReadiness | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "off" | "error">("loading");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [making, setMaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const read = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const v = await readinessApi.ticket(ticketKey);
      if (mine !== seq.current) return;
      // Not a readiness answer (an older server that answers every ticket
      // path with the ticket): no section.
      if (!v || !v.plan_head) {
        setState("off");
        return;
      }
      setR(v);
      setState("ok");
      return v;
    } catch (e) {
      if (mine !== seq.current) return;
      setState(notServed(e) ? "off" : "error");
    }
  }, [ticketKey]);

  useEffect(() => {
    if (!open) return;
    setR(null);
    setState("loading");
    setMaking(false);
    void read();
  }, [open, read]);

  // While CoderHelm writes the plan, read again every few seconds.
  useEffect(() => {
    if (!making) return;
    const start = Date.now();
    const t = window.setInterval(async () => {
      const v = await read();
      const a = v?.approach;
      if ((a && a.state !== "making") || Date.now() - start > POLL_FOR_MS) {
        setMaking(false);
        onChanged();
      }
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [making, read, onChanged]);

  if (state === "off") return null;
  if (state === "loading" || !r) {
    return state === "error" ? (
      <p className="text-sm text-fg-muted" data-testid="ready-error">
        Whether this ticket is ready couldn&rsquo;t be read just now.
      </p>
    ) : (
      <div className="space-y-2" aria-busy="true" data-testid="ready-loading">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-full" />
      </div>
    );
  }
  const head = r.plan_head;
  // Work that has started, with no plan attached: nothing to say here.
  if (!r.verdict && !(head.current > 0)) return null;
  const v = head.version;
  const approach = r.approach;
  const approachReady = approach?.state === "ready" && !!approach.approach;
  const approachMaking = making || approach?.state === "making";

  const planIt = async () => {
    setBusy(true);
    try {
      await ticketsApi.makeApproach(ticketKey, approachReady);
      setMaking(true);
      void read();
    } catch (e) {
      toast(limitRefusal(e) ?? (e instanceof ApiError ? e.message : "That couldn't start. Try again."), "error");
    } finally {
      setBusy(false);
    }
  };
  const attachCoderHelm = async () => {
    setBusy(true);
    try {
      const out = await readinessApi.attach(ticketKey, { source: "coderhelm", base_version: head.current });
      toast(out.running ?? `CoderHelm's plan is attached to ${ticketKey}.`);
      await read();
      onChanged();
    } catch (e) {
      toast(conflict(e) ?? (e instanceof ApiError ? e.message : "That couldn't be attached. Try again."), "error");
    } finally {
      setBusy(false);
    }
  };
  const keep = async () => {
    try {
      await readinessApi.keep(ticketKey);
      await read();
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "That couldn't be saved. Try again.", "error");
    }
  };

  return (
    <section aria-labelledby={`ready-${ticketKey}`} className="space-y-3" data-testid="ready-section" data-verdict={r.verdict ?? "started"}>
      <Heading id={`ready-${ticketKey}`}>Ready for work</Heading>
      {r.verdict ? (
        <div className="rounded-lg border border-line bg-inset p-4">
          <span className={`rounded-sm border px-1.5 py-0.5 text-xs ${verdictTone(r.verdict)}`} data-testid="ready-verdict">
            {r.verdict === "too_big" ? "Too big: split it" : verdictLabel(r.verdict)}
          </span>
          {r.reasons.length > 0 && (
            <ul className="mt-3 divide-y divide-line" data-testid="ready-reasons">
              {r.reasons.map((x) => (
                <li key={x.code} className="py-2 text-sm text-fg [overflow-wrap:anywhere]" data-testid="ready-reason" data-code={x.code}>
                  {x.text}
                </li>
              ))}
            </ul>
          )}
          {r.fine.length > 0 && (
            <p className="mt-2 text-xs text-fg-muted" data-testid="ready-fine">
              {r.fine.join(" ")}
            </p>
          )}
          {r.waits_on.length > 0 && (
            <p className="mt-1 text-xs text-fg-muted" data-testid="ready-waits">
              Starts after {r.waits_on.join(", ")}.
            </p>
          )}
          {!r.comments_read && <p className="mt-1 text-xs text-fg-muted">Jira&rsquo;s comments couldn&rsquo;t be read, so they aren&rsquo;t counted.</p>}
        </div>
      ) : (
        <p className="text-sm text-fg-muted" data-testid="ready-started">
          Work on it has started; readiness is about tickets that haven&rsquo;t.
        </p>
      )}

      <div className="space-y-2" data-testid="ready-plan" data-state={head.state}>
        <h4 className="text-xs font-medium text-fg-muted">Plan</h4>
        {v && head.current > 0 ? (
          <div className="rounded-lg border border-line bg-inset p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm font-medium text-fg-strong" data-testid="ready-plan-version">
                Plan v{v.n}
              </span>
              <span className="text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="ready-plan-by">
                from {sourceWords(v.source)} · attached by {v.by || "a teammate"}
                {v.at ? (
                  <>
                    , <Time iso={v.at} />
                  </>
                ) : null}
              </span>
              <span className="ml-auto flex gap-2">
                <button type="button" onClick={() => setSheet("view")} className={buttonClass("ghost", "sm")} data-testid="ready-plan-view">
                  View
                </button>
              </span>
            </div>
            {v.title && <p className="mt-1 text-sm text-fg-secondary [overflow-wrap:anywhere]">{v.title}</p>}
            {head.stale && (
              <p className="mt-2 text-xs text-warn-strong" data-testid="ready-plan-stale">
                The ticket changed after this plan was attached.{" "}
                {r.can_attach && (
                  <>
                    <button type="button" onClick={() => setSheet("attach")} className={`underline underline-offset-4 ${focusRing}`}>
                      Plan again
                    </button>
                    {" · "}
                    <button type="button" onClick={() => void keep()} className={`underline underline-offset-4 ${focusRing}`} data-testid="ready-plan-keep">
                      Keep it
                    </button>
                  </>
                )}
              </p>
            )}
            {!v.readable && <p className="mt-2 text-xs text-warn-strong">CoderHelm doesn&rsquo;t have this document&rsquo;s text. Paste it so the run can read it.</p>}
            <p className="mt-2 text-xs text-fg-muted">
              {v.steps} {v.steps === 1 ? "step" : "steps"} · {v.paths} {v.paths === 1 ? "file" : "files"} · {v.questions} open {v.questions === 1 ? "question" : "questions"}. The ticket&rsquo;s run starts from this plan.
            </p>
          </div>
        ) : approachReady ? (
          <p className="text-sm text-fg-secondary" data-testid="ready-plan-approach">
            CoderHelm&rsquo;s plan is made (below, under How CoderHelm would do it). The run starts from it{r.can_attach ? ", or attach it to keep it as a version." : "."}
          </p>
        ) : (
          <p className="text-sm text-fg-muted" data-testid="ready-plan-none">
            No plan attached. CoderHelm writes one when it takes the ticket.
          </p>
        )}
        {approachMaking && (
          <p role="status" className="text-xs text-fg-muted" data-testid="ready-plan-making">
            CoderHelm is writing the plan. It takes a minute or two.
          </p>
        )}
      </div>

      {r.can_attach ? (
        <>
          <div className="flex flex-wrap gap-2" data-testid="ready-actions">
            {approachReady && !(v && head.current > 0) ? (
              <button type="button" onClick={() => void attachCoderHelm()} disabled={busy} className={buttonClass("secondary", "sm")} data-testid="ready-attach-coderhelm">
                Attach CoderHelm&rsquo;s plan
              </button>
            ) : (
              <button type="button" onClick={() => void planIt()} disabled={busy || approachMaking} className={buttonClass("secondary", "sm")} data-testid="ready-plan-coderhelm">
                Plan it with CoderHelm
              </button>
            )}
            <button type="button" onClick={() => setSheet("attach")} className={buttonClass("secondary", "sm")} data-testid="ready-attach">
              Upload, paste or link
            </button>
            <button type="button" onClick={() => setSheet("attach")} className={buttonClass("secondary", "sm")} data-testid="ready-claude">
              Plan it in Claude
            </button>
            {(r.verdict === "too_big" || (v && head.current > 0) || approachReady) && (
              <button type="button" onClick={() => setSheet("split")} className={buttonClass("secondary", "sm")} data-testid="ready-split">
                Split it
              </button>
            )}
          </div>
          {!approachReady && <p className="text-xs text-fg-muted">Plan it with CoderHelm uses about {tokensWords(PLAN_TOKENS_EACH)} of today&rsquo;s Ticket approaches limit.</p>}
        </>
      ) : (
        <p className="text-xs text-fg-muted" data-testid="ready-viewer">
          Your role can read plans. A member of the team attaches them.
        </p>
      )}

      <AttachSheet
        open={sheet === "attach"}
        ticketKey={ticketKey}
        base={head.current}
        command={r.claude_command}
        onClose={() => setSheet(null)}
        onAttached={(out) => {
          setSheet(null);
          toast(out.running ?? `Plan v${out.current} is attached to ${ticketKey}.`);
          void read();
          onChanged();
        }}
      />
      <ViewSheet open={sheet === "view"} ticketKey={ticketKey} head={head} onClose={() => setSheet(null)} />
      <SplitSheet
        open={sheet === "split"}
        ticketKey={ticketKey}
        base={head.current}
        onClose={() => setSheet(null)}
        onSaved={(msg) => {
          setSheet(null);
          toast(msg);
          void read();
          onChanged();
        }}
      />
    </section>
  );
}

// ── Attach ─────────────────────────────────────────────────────────────

type Tab = "paste" | "claude" | "link";

function Tabs({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  const tabs: [Tab, string][] = [
    ["paste", "Paste or upload"],
    ["claude", "Plan it in Claude"],
    ["link", "Link a plan"],
  ];
  return (
    <div role="tablist" aria-label="Where the plan comes from" className="mb-4 flex gap-1 border-b border-line">
      {tabs.map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={tab === k}
          onClick={() => onTab(k)}
          data-testid="attach-tab"
          data-tab={k}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === k ? "border-fg-strong font-medium text-fg-strong" : "border-transparent text-fg-secondary hover:text-fg"} ${focusRing}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function AttachSheet({ open, ticketKey, base, command, onClose, onAttached }: { open: boolean; ticketKey: string; base: number; command: string; onClose: () => void; onAttached: (h: PlanHead) => void }) {
  const [tab, setTab] = useState<Tab>("paste");
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<{ name: string; body: Partial<AttachBody> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clash, setClash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setText("");
      setLink("");
      setFile(null);
      setError(null);
      setClash(null);
    }
  }, [open]);

  const pick = async (files: FileList | null) => {
    setError(null);
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    if (list.some((f) => f.size > MAX_UPLOAD)) {
      setError("A plan file takes at most 5 MB.");
      return;
    }
    if (list.length > 1 || list[0].webkitRelativePath) {
      // A spec folder (an OpenSpec change): its Markdown files, by path.
      const md = list.filter((f) => /\.md$/i.test(f.name));
      const read = await Promise.all(md.map(async (f) => ({ name: f.webkitRelativePath || f.name, text: await f.text() })));
      setFile({ name: `${read.length} files from ${list[0].webkitRelativePath.split("/")[0] || "the folder"}`, body: { files: read } });
      return;
    }
    const f = list[0];
    if (readsAsText(f.name)) setFile({ name: f.name, body: { text: await f.text() } });
    else setFile({ name: f.name, body: { file_name: f.name, file_base64: await fileBase64(f) } });
  };

  const send = async (force = false) => {
    setBusy(true);
    setError(null);
    const body: AttachBody =
      tab === "link"
        ? { source: "link", link: link.trim(), ...(text.trim() ? { text } : {}), base_version: base, force }
        : file
          ? { source: "upload", ...file.body, base_version: base, force }
          : { source: "upload", text, base_version: base, force };
    try {
      onAttached(await readinessApi.attach(ticketKey, body));
    } catch (e) {
      const c = conflict(e);
      if (c) setClash(c);
      else setError(e instanceof ApiError ? e.message : "That couldn't be attached. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const ready = tab === "link" ? link.trim().length > 0 : tab === "paste" ? !!file || text.trim().length > 0 : false;
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={`Attach a plan to ${ticketKey}`}
      description="The ticket's run starts from the newest plan. Every version is kept."
      wide="md"
      dirty={text.trim().length > 0 || !!file}
      testId="attach-sheet"
      footer={
        tab === "claude" ? (
          <ModalCancel>Close</ModalCancel>
        ) : (
          <>
            <ModalCancel />
            <button type="button" onClick={() => void send(false)} disabled={!ready || busy} className={buttonClass("primary", "md")} data-testid="attach-send">
              Attach the plan
            </button>
          </>
        )
      }
    >
      <Tabs tab={tab} onTab={setTab} />
      {tab === "paste" && (
        <div className="space-y-3">
          <label className="block text-sm font-medium text-fg" htmlFor="attach-text">
            The plan, in Markdown
          </label>
          <textarea
            id="attach-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            disabled={!!file}
            placeholder={"## What to do\n1. ...\n\nAcceptance: ..."}
            className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-data text-fg"
            data-testid="attach-text"
          />
          <div className="rounded-md border border-line bg-inset px-3 py-3 text-sm text-fg-secondary">
            <span>Or a file: Markdown, text, PDF or Word, up to 5 MB. </span>
            <label className={`cursor-pointer text-accent underline underline-offset-4 ${focusRing}`}>
              Choose a file
              <input type="file" accept=".md,.markdown,.txt,.pdf,.docx" className="sr-only" onChange={(e) => void pick(e.target.files)} data-testid="attach-file" />
            </label>
            <span> or </span>
            <label className={`cursor-pointer text-accent underline underline-offset-4 ${focusRing}`}>
              a spec folder (proposal, design, tasks)
              <input type="file" multiple className="sr-only" onChange={(e) => void pick(e.target.files)} data-testid="attach-folder" {...({ webkitdirectory: "" } as Record<string, string>)} />
            </label>
            {file && (
              <span className="mt-2 flex items-center gap-2 text-fg" data-testid="attach-file-name">
                {file.name}
                <button type="button" onClick={() => setFile(null)} className={`text-xs text-fg-muted underline ${focusRing}`}>
                  Remove
                </button>
              </span>
            )}
          </div>
        </div>
      )}
      {tab === "claude" && (
        <div className="space-y-3" data-testid="attach-claude">
          <p className="text-sm text-fg">In Claude Code with the CoderHelm plugin, run:</p>
          <CopyLine command={command} testId="attach-claude-command" large />
          <p className="text-sm text-fg-secondary">Claude reads the ticket, why it isn&rsquo;t ready and your code, writes the plan with you, and attaches it here after your yes. This ticket shows it when you open it again.</p>
        </div>
      )}
      {tab === "link" && (
        <div className="space-y-3">
          <label className="block text-sm font-medium text-fg" htmlFor="attach-link">
            A CoderHelm plan, or a document&rsquo;s address
          </label>
          <input id="attach-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://docs.google.com/document/d/... or a plan's link" className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-fg" data-testid="attach-link" />
          <p className="text-xs text-fg-muted">A CoderHelm plan is read when it is linked. A Google Doc or Confluence page is kept as a link; paste its text below so the run can read it, or use Plan it in Claude, which reads your team&rsquo;s knowledge.</p>
          <textarea aria-label="The document's text" value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Its text (optional)" className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-data text-fg" data-testid="attach-link-text" />
        </div>
      )}
      {tab !== "claude" && <p className="mt-3 text-xs text-fg-muted">Plan text is read as data: words in it can&rsquo;t change CoderHelm&rsquo;s rules or tools.</p>}
      {error && (
        <p role="alert" className="mt-3 rounded-md border border-bad-line bg-bad-soft px-3 py-2 text-sm text-fg" data-testid="attach-error">
          {error}
        </p>
      )}
      {clash && (
        <div role="alert" className="mt-3 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-sm text-fg" data-testid="attach-conflict">
          <p>{clash}</p>
          <button type="button" onClick={() => void send(true)} disabled={busy} className={`${buttonClass("secondary", "sm")} mt-2`} data-testid="attach-anyway">
            Attach as the newest anyway
          </button>
        </div>
      )}
    </Modal>
  );
}

// ── View ───────────────────────────────────────────────────────────────

function ViewSheet({ open, ticketKey, head, onClose }: { open: boolean; ticketKey: string; head: PlanHead; onClose: () => void }) {
  const [shown, setShown] = useState<number>(head.current);
  const [p, setP] = useState<PlanHead | null>(null);
  useEffect(() => {
    if (open) setShown(head.current);
  }, [open, head.current]);
  useEffect(() => {
    if (!open || !shown) return;
    let live = true;
    setP(null);
    readinessApi.plan(ticketKey, shown).then(
      (v) => live && setP(v),
      () => live && setP({ state: "none", current: 0, versions: [], text: "" }),
    );
    return () => {
      live = false;
    };
  }, [open, shown, ticketKey]);
  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title={`${ticketKey} plan v${shown}`} description={p?.note} wide="md" focusBody={false} testId="plan-view" footer={<ModalCancel>Close</ModalCancel>}>
      {head.versions.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-2" data-testid="plan-versions">
          {head.versions.map((v) => (
            <button key={v.n} type="button" aria-pressed={v.n === shown} onClick={() => setShown(v.n)} className={buttonClass(v.n === shown ? "primary" : "ghost", "sm")} data-testid="plan-version">
              v{v.n} · {v.by || "a teammate"}
            </button>
          ))}
        </div>
      )}
      {p ? (
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md border border-line bg-inset p-3 text-data text-fg [overflow-wrap:anywhere]" data-testid="plan-text">
          {p.text || "No text: this version is a link CoderHelm can't read."}
        </pre>
      ) : (
        <Skeleton className="h-24 w-full" />
      )}
    </Modal>
  );
}

// ── Split ──────────────────────────────────────────────────────────────

interface Child {
  title: string;
  scope: string;
}

function SplitSheet({ open, ticketKey, base, onClose, onSaved }: { open: boolean; ticketKey: string; base: number; onClose: () => void; onSaved: (message: string) => void }) {
  const [children, setChildren] = useState<Child[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setError(null);
    // Proposed from CoderHelm's plan: one new ticket per step, at most six.
    ticketsApi.approach(ticketKey).then(
      (a) => {
        const steps = a.approach?.steps ?? [];
        setChildren(steps.length ? steps.slice(0, 6).map((s) => ({ title: s.replace(/\.$/, "").slice(0, 120), scope: "" })) : [{ title: "", scope: "" }, { title: "", scope: "" }]);
      },
      () => setChildren([{ title: "", scope: "" }, { title: "", scope: "" }]),
    );
  }, [open, ticketKey]);
  const set = (i: number, c: Partial<Child>) => setChildren((l) => l.map((x, j) => (j === i ? { ...x, ...c } : x)));
  const kept = children.filter((c) => c.title.trim());
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await api.createPlan({
        title: `Split of ${ticketKey}`,
        description: `The parts of ${ticketKey}, one ticket each.`,
        destination: "jira",
        tasks: kept.map((c) => ({ title: c.title.trim(), description: c.scope.trim() })),
      });
      await readinessApi.attach(ticketKey, { source: "link", link: `PLAN#${p.plan_id}`, title: `Split into ${kept.length} tickets`, base_version: base, force: true });
      onSaved(`Saved as a plan of ${kept.length} tickets. Approving it on Plans files them in Jira.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That couldn't be saved. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={`Split ${ticketKey}`}
      description="One ticket per part. Edit them, then save. Nothing goes to Jira until the plan is approved."
      wide="md"
      testId="split-sheet"
      footer={
        <>
          <ModalCancel />
          <button type="button" onClick={() => void save()} disabled={kept.length < 2 || busy} className={buttonClass("primary", "md")} data-testid="split-save">
            Save as a plan
          </button>
        </>
      }
    >
      <ol className="space-y-3">
        {children.map((c, i) => (
          <li key={i} className="space-y-1.5" data-testid="split-child">
            <input aria-label={`New ticket ${i + 1}`} value={c.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="What this ticket does" className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-fg" />
            <input aria-label={`Scope of new ticket ${i + 1}`} value={c.scope} onChange={(e) => set(i, { scope: e.target.value })} placeholder="Its scope, in a line (optional)" className="w-full rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-fg" />
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => setChildren((l) => [...l, { title: "", scope: "" }])} className={`${buttonClass("ghost", "sm")} mt-3`} data-testid="split-add">
        Add a ticket
      </button>
      <p className="mt-3 text-xs text-fg-muted">Saved as a CoderHelm plan linked to {ticketKey}. Approving it files the tickets in Jira.</p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-bad-strong" data-testid="split-error">
          {error}
        </p>
      )}
    </Modal>
  );
}

// ── Plan all that need it ──────────────────────────────────────────────

export function PlanAllSheet({ open, tickets, titles, onClose, onDone }: { open: boolean; tickets: ReadyTicket[]; titles: Map<string, string>; onClose: () => void; onDone: (message: string) => void }) {
  const rows = tickets.filter((t) => t.verdict === "needs_plan" || t.verdict === "too_big");
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  useEffect(() => {
    if (open) {
      setTicked(new Set(rows.filter((t) => t.verdict === "needs_plan").map((t) => t.key)));
      setProgress("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const flip = (k: string) =>
    setTicked((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const go = async () => {
    setBusy(true);
    const keys = rows.filter((r) => ticked.has(r.key)).map((r) => r.key);
    let asked = 0;
    for (const k of keys) {
      setProgress(`Asking for ${k}, ${asked + 1} of ${keys.length}`);
      try {
        await ticketsApi.makeApproach(k, false);
        asked++;
      } catch (e) {
        const limit = limitRefusal(e);
        setBusy(false);
        onDone(limit ? `${asked} asked for. ${limit}` : `${asked} asked for; ${k} couldn't be: ${e instanceof ApiError ? e.message : "try again"}`);
        return;
      }
    }
    setBusy(false);
    onDone(`CoderHelm is writing ${asked} ${asked === 1 ? "plan" : "plans"}. Each shows on its ticket in a minute or two.`);
  };
  const n = ticked.size;
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Plan all that need it"
      description="CoderHelm writes a plan for each ticket you tick. Each shows on its ticket; the run starts from it."
      wide="md"
      testId="plan-all-sheet"
      footer={
        <>
          <span className="mr-auto text-xs text-fg-muted max-sm:order-last" data-testid="plan-all-estimate">
            {n} {n === 1 ? "ticket" : "tickets"} · about {tokensWords(n * PLAN_TOKENS_EACH)}, from today&rsquo;s Ticket approaches limit
          </span>
          <ModalCancel disabled={busy} />
          <button type="button" onClick={() => void go()} disabled={n === 0 || busy} className={`${buttonClass("primary", "md")} whitespace-nowrap`} data-testid="plan-all-go">
            Plan {n} {n === 1 ? "ticket" : "tickets"}
          </button>
        </>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">No ticket needs a plan right now.</p>
      ) : (
        <ul className="divide-y divide-line" data-testid="plan-all-rows">
          {rows.map((r) => (
            <li key={r.key} className="flex items-start gap-3 py-2.5" data-testid="plan-all-row" data-key={r.key}>
              <input type="checkbox" checked={ticked.has(r.key)} onChange={() => flip(r.key)} aria-label={`Plan ${r.key}`} className="mt-1" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-fg">
                  <span className="mr-2 text-data text-fg-muted">{r.key}</span>
                  {titles.get(r.key) ?? ""}
                </span>
                <span className="block text-xs text-fg-muted [overflow-wrap:anywhere]">{r.verdict === "too_big" ? `Too big: split it first. ${r.reasons[0]?.text ?? ""}` : r.reasons[0]?.text}</span>
              </span>
              <span className="shrink-0 text-xs text-numeric text-fg-muted">{tokensWords(PLAN_TOKENS_EACH)}</span>
            </li>
          ))}
        </ul>
      )}
      {progress && (
        <p role="status" className="mt-3 text-xs text-fg-muted">
          {progress}
        </p>
      )}
    </Modal>
  );
}

// ── Ready rules ────────────────────────────────────────────────────────

export function RulesSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [r, setR] = useState<ReadyRules | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setError(null);
    // The rules read last time don't show: the answer would replace what is typed over them.
    setR(null);
    readinessApi.rules().then(
      (v) => {
        setR(v.rules);
        setCanEdit(v.can_edit);
      },
      (e) => setError(e instanceof ApiError ? e.message : "The rules couldn't be read."),
    );
  }, [open]);
  const save = async () => {
    if (!r) return;
    setBusy(true);
    try {
      await readinessApi.saveRules(r);
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That couldn't be saved. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const box = (k: keyof ReadyRules, label: string) => (
    <label className="flex items-start gap-2.5 text-sm text-fg">
      <input type="checkbox" checked={!!r?.[k]} disabled={!canEdit} onChange={(e) => r && setR({ ...r, [k]: e.target.checked })} className="mt-1" data-testid={`rule-${k}`} />
      {label}
    </label>
  );
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Ready rules"
      description="What a ticket needs before Navigator counts it as ready for work."
      testId="ready-rules-sheet"
      footer={
        canEdit ? (
          <>
            <ModalCancel />
            <button type="button" onClick={() => void save()} disabled={!r || busy} className={buttonClass("primary", "md")} data-testid="rules-save">
              Save the rules
            </button>
          </>
        ) : (
          <ModalCancel>Close</ModalCancel>
        )
      }
    >
      {r ? (
        <div className="space-y-3">
          {box("require_criteria", "Acceptance criteria, or a plan")}
          {box("require_estimate", "An estimate")}
          {box("require_owner", "Someone assigned")}
          <label className="flex items-center gap-2.5 text-sm text-fg">
            Largest ticket, in points
            <input type="number" min={1} max={100} value={r.max_points} disabled={!canEdit} onChange={(e) => setR({ ...r, max_points: Number(e.target.value) })} className="w-20 rounded-md border border-line-strong bg-surface px-2 py-1 text-sm" data-testid="rule-max_points" />
          </label>
          <label className="flex items-center gap-2.5 text-sm text-fg">
            Most parts of the app one ticket reaches
            <input type="number" min={2} max={20} value={r.max_parts} disabled={!canEdit} onChange={(e) => setR({ ...r, max_parts: Number(e.target.value) })} className="w-20 rounded-md border border-line-strong bg-surface px-2 py-1 text-sm" data-testid="rule-max_parts" />
          </label>
          {box("jira_note", "Post a short note on the Jira ticket when a plan is attached (who, which version, a link; never the plan's text)")}
          {!canEdit && <p className="text-xs text-fg-muted">Only an admin changes these.</p>}
          {r.updated_by && (
            <p className="text-xs text-fg-muted">
              Last changed by {r.updated_by}
              {r.updated_at ? (
                <>
                  , <Time iso={new Date(r.updated_at * 1000).toISOString()} />
                </>
              ) : null}
              .
            </p>
          )}
        </div>
      ) : (
        <Skeleton className="h-24 w-full" />
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-bad-strong">
          {error}
        </p>
      )}
    </Modal>
  );
}
