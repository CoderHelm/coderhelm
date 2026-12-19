"use client";

// From an idea (screen 03b): a conversation, not a form. CoderHelm says what
// it found in the code first, then asks at most four questions a turn, each
// with tap answers, why it matters, and "Leave it open". "The voyage so far"
// fills beside it and offers "Draft the breakdown" as soon as there is
// enough. More answers sharpen the draft; they are never required.
//
// One primary button at a time (lib/new-voyage.ts ideaPrimary): Start before
// there is a draft, then Send, then Draft the breakdown once there is enough.
// A button that is off says why in the footer, and what CoderHelm is doing
// shows there too, in a line kept for it, so nothing moves while it works.

import Link from "next/link";
import { Fragment, useRef, useState } from "react";
import { Callout } from "@/components/callout";
import { PaperclipIcon } from "@/components/icons";
import { Modal, ModalCancel } from "@/components/modal";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { voyagesApi, type NewVoyage, type Question, type Voyage, type VoyageTemplate } from "@/lib/voyages";
import { ideaBlocker, ideaPrimary } from "@/lib/new-voyage";
import { BusyButton, NextSteps, PanelFooter, RepoChip, SideCard, WayFrame, Words, problemText } from "./shared";

function Logo() {
  return (
    <svg viewBox="0 0 512 512" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
      <polygon points="106,416 158,416 226,96 174,96" fill="currentColor" />
      <polygon points="196,416 248,416 316,96 264,96" className="fill-accent-solid" />
      <polygon points="286,416 338,416 406,96 354,96" fill="currentColor" />
    </svg>
  );
}

/** One question inside CoderHelm's turn: its words, why it matters, and tap answers. */
function Ask({ q, n, onAnswer, busy, pending }: { q: Question; n: number; onAnswer: (q: Question, option: string | null, open?: boolean) => void; busy: boolean; pending?: string | null }) {
  const opts = [...(q.options ?? []), { id: "__open", label: "Leave it open" }];
  return (
    <div className="mt-4 first:mt-0" data-testid="idea-question" data-question={q.id}>
      <p className="font-medium text-fg">
        {n}. {q.text}
      </p>
      {q.why && <p className="mt-1 text-xs text-fg-muted">{q.why}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={q.text}>
        {opts.map((o) => {
          // The answer being saved shows as chosen at once; the rest wait for it.
          const chosen = pending !== undefined ? pending === o.id : o.id === "__open" ? q.answer === "open" : q.answer === o.id;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={chosen}
              aria-busy={pending === o.id || undefined}
              disabled={busy}
              onClick={() => onAnswer(q, o.id === "__open" ? null : o.id, o.id === "__open")}
              className={`inline-flex min-h-8 items-center rounded-full border px-3 text-xs ${chosen ? "border-accent-line bg-accent-soft text-accent-strong" : "border-line-strong text-fg-secondary hover:bg-control"} ${focusRing}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** CoderHelm's side of the conversation: its mark, then the words. */
function Bubble({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <li className="flex gap-3" data-testid={testId}>
      <span aria-hidden="true" className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-inset text-fg-strong">
        <Logo />
      </span>
      <div className="min-w-0 max-w-[85%] text-sm text-fg-secondary">{children}</div>
    </li>
  );
}

type Busy = "start" | "send" | "answer" | "attach" | "import" | "draft";

const BUSY_NOTE: Record<Busy, string> = {
  start: "CoderHelm is reading your code…",
  send: "CoderHelm is reading your words with the code…",
  answer: "Saving your answer…",
  attach: "Uploading…",
  import: "Linking the tickets…",
  draft: "Starting the breakdown…",
};

/**
 * `template`: a new voyage starts shaped by it, named after it until the
 * person names it.
 */
export function IdeaFlow({ voyage, template, onChange, onRead }: { voyage: Voyage | null; template?: VoyageTemplate | null; onChange: (v: Voyage) => void; onRead: (v: Voyage) => void }) {
  const [text, setText] = useState("");
  const [name, setName] = useState(template?.title ?? "");
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ q: string; option: string } | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [attached, setAttached] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const retry = useRef<(() => void) | null>(null);
  const turns = voyage?.turns ?? [];
  const qs = new Map((voyage?.questions ?? []).map((q) => [q.id, q]));
  const soFar = voyage?.so_far;
  const repos = [...new Set([...(soFar?.repos ?? []), ...(voyage?.repos ?? [])])];
  const primary = ideaPrimary(!!voyage, !!soFar?.can_draft);
  const blocker = ideaBlocker(text, !!voyage);

  /** Runs one request; a failure is said with Try again, which runs it again. */
  const run = (kind: Busy, f: () => Promise<Voyage | void>, fallback = "That didn't go through.") => {
    const go = () => {
      setBusy(kind);
      setError(null);
      retry.current = null;
      f()
        .then((v) => {
          if (v) onChange(v);
        })
        .catch((e) => {
          setError(problemText(e, fallback));
          retry.current = go;
        })
        .finally(() => {
          setBusy(null);
          setPending(null);
        });
    };
    go();
  };

  const send = () => {
    const t = text.trim();
    if (!t || busy) return;
    run(voyage ? "send" : "start", async () => {
      const first: NewVoyage = template ? { text: t, title: name.trim() || null, template: template.id } : { text: t };
      const v = voyage ? await voyagesApi.sayToVoyage(voyage.id, { text: t }) : await voyagesApi.createVoyage(first);
      setText("");
      return v;
    }, voyage ? "Your words didn't reach CoderHelm." : "The voyage didn't start.");
  };

  const answer = (q: Question, option: string | null, open = false) => {
    if (!voyage || busy) return;
    setPending({ q: q.id, option: open ? "__open" : option ?? "" });
    run("answer", () => voyagesApi.answerVoyageQuestion(voyage.id, { question_id: q.id, option, leave_open: open }), "Your answer wasn't saved.");
  };

  const attach = (files: File[]) => {
    if (!voyage || !files.length) return;
    run("attach", async () => {
      for (const f of files) {
        const t = await voyagesApi.uploadVoyageSource(voyage.id, { name: f.name, bytes: f.size, content_type: f.type || "application/octet-stream" });
        const put = await fetch(t.upload_url, { method: "PUT", body: f, headers: { "Content-Type": f.type || "application/octet-stream" } });
        if (!put.ok) throw new Error(`${f.name} didn't upload.`);
        await voyagesApi.voyageSourceUploaded(voyage.id, t.source_id);
        setAttached((a) => [...a, f.name]);
      }
    }, "The files didn't upload.");
  };

  const draft = () => {
    if (!voyage || busy) return;
    const go = () => {
      setBusy("draft");
      setError(null);
      retry.current = null;
      voyagesApi
        .readVoyage(voyage.id)
        .then(onRead)
        .catch((e) => {
          setError(problemText(e, "Drafting didn't start."));
          retry.current = go;
        })
        .finally(() => setBusy(null));
    };
    go();
  };

  const problem = error && (
    <div className="mt-4">
      <Callout
        variant="error"
        testId="idea-error"
        actions={
          retry.current ? (
            <button type="button" onClick={() => retry.current?.()} className={buttonClass("secondary", "sm")} data-testid="idea-retry">
              Try again
            </button>
          ) : undefined
        }
      >
        <p>{error}</p>
      </Callout>
    </div>
  );

  const onKeys = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send();
    }
  };

  // ── Before there is a draft: one box to describe the change, and Start ──
  const first = (
    <>
      {template && (
        <label className="mb-4 block">
          <span className="text-sm font-medium text-fg">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={`${inputClass} mt-1.5`} placeholder="CoderHelm names it from the idea when you leave it empty" data-testid="idea-name" />
        </label>
      )}
      <label className="flex min-h-0 flex-1 flex-col">
        <span className="text-sm font-medium text-fg">What should change?</span>
        <span className="mt-0.5 text-xs text-fg-muted">A sentence, rough notes or what was said on a call.</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeys}
          readOnly={busy === "start"}
          aria-busy={busy === "start" || undefined}
          placeholder="Let shoppers save addresses so checkout is faster…"
          className={`${inputClass} mt-2 block min-h-48 flex-1 resize-none py-2 ${busy === "start" ? "text-fg-muted" : ""}`}
          data-testid="idea-text"
        />
      </label>
      {problem}
      <div className="mt-auto pt-4">
        <PanelFooter busy={busy === "start"} note={busy === "start" ? BUSY_NOTE.start : blocker ?? <span className="max-md:hidden">Press ⌘ Enter or Ctrl Enter to start.</span>}>
          <Link href="/voyages" className={buttonClass("ghost", "md")}>Cancel</Link>
          <BusyButton busy={busy === "start"} busyLabel="Starting" disabled={!!blocker || !!busy} onClick={send} data-testid="idea-send">
            Start
          </BusyButton>
        </PanelFooter>
      </div>
    </>
  );

  // ── The conversation, then a smaller box for more words ──
  const convo = (
    <>
      <ol className="space-y-5" aria-label="The conversation" data-testid="idea-conversation">
        {turns.map((t, i) =>
          t.by === "person" ? (
            <li key={i} className="flex justify-end" data-testid="turn-person">
              <div className="max-w-[80%] rounded-lg bg-control px-3 py-2 text-sm text-fg [overflow-wrap:anywhere]">{t.text}</div>
            </li>
          ) : (
            <Fragment key={i}>
              {(() => {
                const ids = (t.question_ids ?? []).filter((id) => qs.has(id));
                const head = (
                  <>
                    <span className="sr-only">CoderHelm: </span>
                    {(t.found ?? []).map((f, k) => (
                      <p key={k} className="mb-2"><Words text={f} repos={repos} /></p>
                    ))}
                    {t.text && <p><Words text={t.text} repos={repos} /></p>}
                  </>
                );
                if (!ids.length) return <Bubble testId="turn-coderhelm">{head}</Bubble>;
                return ids.map((id, k) => (
                  <Bubble key={id} testId={k === 0 ? "turn-coderhelm" : undefined}>
                    {k === 0 && <div className="mb-3">{head}</div>}
                    <Ask q={qs.get(id)!} n={k + 1} onAnswer={answer} busy={!!busy} pending={pending?.q === id ? pending.option : undefined} />
                  </Bubble>
                ));
              })()}
            </Fragment>
          ),
        )}
      </ol>
      <div className="mt-5 rounded-lg border border-line-strong bg-canvas p-2">
        <label className="block">
          <span className="sr-only">Answer, add detail, or paste notes</span>
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeys}
            readOnly={busy === "send"}
            placeholder="Answer, add detail, or paste notes. You can also attach files."
            className="block w-full resize-none bg-transparent px-2 py-1 text-sm text-fg placeholder-fg-subtle focus:outline-none"
            data-testid="idea-text"
          />
        </label>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" disabled={!!busy} onClick={() => fileInput.current?.click()} className={buttonClass("ghost", "sm")}>
            <span className="-ml-0.5 mr-1.5 inline-flex h-3.5 w-3.5 [&_svg]:h-full [&_svg]:w-full"><PaperclipIcon /></span>
            Attach
          </button>
          <button type="button" disabled={!!busy} onClick={() => setLinkOpen(true)} className={buttonClass("ghost", "sm")}>Import tickets</button>
          <input
            ref={fileInput}
            type="file"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-label="Attach files"
            onChange={(e) => {
              const f = Array.from(e.target.files ?? []);
              e.target.value = "";
              attach(f);
            }}
          />
          {attached.length > 0 && <p className="ml-1 min-w-0 truncate text-xs text-fg-muted" data-testid="attached">Attached: {attached.join(", ")}</p>}
        </div>
      </div>
      {problem}
      <div className="mt-auto pt-4">
        <PanelFooter busy={!!busy && busy !== "draft"} note={busy && busy !== "draft" ? BUSY_NOTE[busy] : blocker ?? <span className="max-md:hidden">Press ⌘ Enter or Ctrl Enter to send.</span>}>
          <BusyButton busy={busy === "send"} busyLabel="Sending" variant={primary === "send" ? "primary" : "secondary"} disabled={!!blocker || !!busy} onClick={send} data-testid="idea-send">
            Send
          </BusyButton>
        </PanelFooter>
      </div>
    </>
  );

  const rail = !voyage ? (
    <NextSteps
      steps={[
        "CoderHelm reads your code for what the change touches.",
        "It asks only what it can’t find out, with answers you tap.",
        "When there is enough, you draft the breakdown and review it.",
      ]}
    />
  ) : (
    <SideCard title="The voyage so far" testId="so-far">
      <p className="text-xs text-fg-muted">It grows as you answer. Nothing is saved anywhere else yet.</p>
      <dl className="mt-3 space-y-3 text-sm">
        <div>
          <dt className="text-xs text-fg-muted">Goal</dt>
          <dd className="mt-0.5 text-fg">{soFar?.goal || <span className="text-fg-muted">Not clear yet</span>}</dd>
        </div>
        {(soFar?.repos ?? []).length > 0 && (
          <div>
            <dt className="text-xs text-fg-muted">Repos</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">{soFar!.repos!.map((r) => <RepoChip key={r} repo={r} />)}</dd>
          </div>
        )}
        {(soFar?.milestones ?? []).length > 0 && (
          <div>
            <dt className="text-xs text-fg-muted">Likely milestones</dt>
            <dd className="mt-1">
              <ol className="space-y-1 text-fg">
                {soFar!.milestones!.map((m, i) => <li key={m}>{i + 1}. {m}</li>)}
              </ol>
            </dd>
          </div>
        )}
        {(soFar?.out_of_scope ?? []).length > 0 && (
          <div>
            <dt className="text-xs text-fg-muted">Out of scope</dt>
            <dd className="mt-0.5 text-fg-secondary">{soFar!.out_of_scope!.join(" · ")}</dd>
          </div>
        )}
        {(soFar?.still_open ?? []).length > 0 && (
          <div>
            <dt className="text-xs text-fg-muted">Still open</dt>
            <dd className="mt-0.5 text-warn">{soFar!.still_open!.join(" · ")}</dd>
          </div>
        )}
      </dl>
      {soFar?.one_run && (
        <div className="mt-4">
          <Callout variant="info" live={false} title="This is one run’s worth" actions={<Link href="/plans/new" className={buttonClass("secondary", "sm")}>Just run it</Link>}>
            <p className="text-fg-secondary">It fits in one pull request. A voyage helps when the work needs more than one.</p>
          </Callout>
        </div>
      )}
      <div className="mt-4 border-t border-line pt-4">
        <p className="flex min-h-9 items-center gap-2 text-xs text-fg-muted" data-testid="draft-note">
          {busy === "draft" ? BUSY_NOTE.draft : soFar?.can_draft ? soFar.draft_text || "Enough to draft. More answers make it sharper, not slower." : "A few more words and CoderHelm can draft the breakdown."}
        </p>
        <div className="mt-3 grid">
          <BusyButton
            busy={busy === "draft"}
            busyLabel="Drafting"
            variant={primary === "draft" ? "primary" : "secondary"}
            disabled={!soFar?.can_draft || !!busy}
            onClick={draft}
            data-testid="draft-breakdown"
          >
            Draft the breakdown
          </BusyButton>
        </div>
      </div>
    </SideCard>
  );

  return (
    <>
      <WayFrame testId="idea-flow" main={voyage ? convo : first} rail={rail} />
      <Modal
        open={linkOpen}
        onOpenChange={setLinkOpen}
        sheet
        title="Import tickets"
        description="A Jira epic or ticket, or a GitHub issue or milestone. It's linked, not copied."
        onSubmit={(e) => {
          e.preventDefault();
          if (!voyage || !/^https?:\/\//.test(link.trim())) return;
          const url = link.trim();
          setLinkOpen(false);
          run("import", async () => {
            await voyagesApi.addVoyageSource(voyage.id, { url });
            setAttached((a) => [...a, url]);
            setLink("");
          }, "The tickets weren't linked.");
        }}
        footer={
          <>
            <ModalCancel />
            <button type="submit" className={buttonClass("primary", "md")}>Import</button>
          </>
        }
      >
        <label className="block">
          <span className="text-sm font-medium text-fg">Link</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://fernway.atlassian.net/browse/FWY-500" className={`${inputClass} mt-1.5`} />
        </label>
      </Modal>
    </>
  );
}
