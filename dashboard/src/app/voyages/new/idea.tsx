"use client";

// From an idea (screen 03b): a conversation, not a form. CoderHelm says what
// it found in the code first, then asks at most four questions a turn, each
// with tap answers, why it matters, and "Leave it open". "The voyage so far"
// fills beside it and offers "Draft the breakdown" as soon as there is
// enough. More answers sharpen the draft; they are never required.

import Link from "next/link";
import { Fragment, useRef, useState } from "react";
import { Callout } from "@/components/callout";
import { PaperclipIcon } from "@/components/icons";
import { Modal, ModalCancel } from "@/components/modal";
import { cardClass } from "@/components/page";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { voyagesApi, type NewVoyage, type Question, type Voyage, type VoyageTemplate } from "@/lib/voyages";
import { RepoChip, SideCard, Words, problemText } from "./shared";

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
function Ask({ q, n, onAnswer, busy }: { q: Question; n: number; onAnswer: (q: Question, option: string | null, open?: boolean) => void; busy: boolean }) {
  const opts = [...(q.options ?? []), { id: "__open", label: "Leave it open" }];
  return (
    <div className="mt-4 first:mt-0" data-testid="idea-question" data-question={q.id}>
      <p className="font-medium text-fg">
        {n}. {q.text}
      </p>
      {q.why && <p className="mt-1 text-xs text-fg-muted">{q.why}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={q.text}>
        {opts.map((o) => {
          const chosen = o.id === "__open" ? q.answer === "open" : q.answer === o.id;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={chosen}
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

/**
 * `template`: a new voyage starts shaped by it, named after it until the
 * person names it.
 */
export function IdeaFlow({ voyage, template, onChange, onRead }: { voyage: Voyage | null; template?: VoyageTemplate | null; onChange: (v: Voyage) => void; onRead: (v: Voyage) => void }) {
  const [text, setText] = useState("");
  const [name, setName] = useState(template?.title ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [attached, setAttached] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const turns = voyage?.turns ?? [];
  const qs = new Map((voyage?.questions ?? []).map((q) => [q.id, q]));
  const soFar = voyage?.so_far;
  const repos = [...new Set([...(soFar?.repos ?? []), ...(voyage?.repos ?? [])])];

  const run = async (f: () => Promise<Voyage | void>) => {
    setBusy(true);
    setError(null);
    try {
      const v = await f();
      if (v) onChange(v);
    } catch (e) {
      setError(problemText(e, "That didn't go through. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const t = text.trim();
    if (!t) return;
    void run(async () => {
      const first: NewVoyage = template ? { text: t, title: name.trim() || null, template: template.id } : { text: t };
      const v = voyage ? await voyagesApi.sayToVoyage(voyage.id, { text: t }) : await voyagesApi.createVoyage(first);
      setText("");
      return v;
    });
  };

  const answer = (q: Question, option: string | null, open = false) => {
    if (!voyage) return;
    void run(() => voyagesApi.answerVoyageQuestion(voyage.id, { question_id: q.id, option, leave_open: open }));
  };

  const attach = (files: File[]) => {
    if (!voyage) return;
    void run(async () => {
      for (const f of files) {
        const t = await voyagesApi.uploadVoyageSource(voyage.id, { name: f.name, bytes: f.size, content_type: f.type || "application/octet-stream" });
        await fetch(t.upload_url, { method: "PUT", body: f, headers: { "Content-Type": f.type || "application/octet-stream" } });
        await voyagesApi.voyageSourceUploaded(voyage.id, t.source_id);
        setAttached((a) => [...a, f.name]);
      }
    });
  };

  const draft = () => {
    if (!voyage) return;
    setBusy(true);
    setError(null);
    voyagesApi
      .readVoyage(voyage.id)
      .then(onRead)
      .catch((e) => setError(problemText(e, "Drafting didn't start. Try again.")))
      .finally(() => setBusy(false));
  };

  const convo = (
    <div className={`${cardClass} sm:p-5`} data-testid="idea-conversation">
      {turns.length === 0 ? (
        <p className="text-sm text-fg-muted">Say what you want in a sentence, rough notes or what was said on a call. CoderHelm reads your code first, then asks only what it can’t find out.</p>
      ) : (
        <ol className="space-y-5" aria-label="The conversation">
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
                      <Ask q={qs.get(id)!} n={k + 1} onAnswer={answer} busy={busy} />
                    </Bubble>
                  ));
                })()}
              </Fragment>
            ),
          )}
        </ol>
      )}
      <form
        className={`${turns.length ? "mt-5" : "mt-4"} rounded-lg border border-line-strong bg-canvas p-2`}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {template && !voyage && (
          <label className="mb-2 flex items-center gap-2 border-b border-line px-2 pb-2">
            <span className="shrink-0 text-xs text-fg-muted">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm text-fg placeholder-fg-subtle focus:outline-none" placeholder="CoderHelm names it from the idea when you leave it empty" data-testid="idea-name" />
          </label>
        )}
        <label className="block">
          <span className="sr-only">{turns.length ? "Answer, add detail, or paste notes" : "Describe the change"}</span>
          <textarea
            rows={turns.length ? 2 : 4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={turns.length ? "Answer, add detail, or paste notes. You can also attach files." : "Let shoppers save addresses so checkout is faster…"}
            className="w-full resize-none bg-transparent px-2 py-1 text-sm text-fg placeholder-fg-subtle focus:outline-none"
            data-testid="idea-text"
          />
        </label>
        {attached.length > 0 && <p className="px-2 pb-1 text-xs text-fg-muted">Attached: {attached.join(", ")}</p>}
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1">
            {voyage && (
              <>
                <button type="button" onClick={() => fileInput.current?.click()} className={buttonClass("ghost", "sm")}>
                  <span className="-ml-0.5 mr-1.5 inline-flex h-3.5 w-3.5 [&_svg]:h-full [&_svg]:w-full"><PaperclipIcon /></span>
                  Attach
                </button>
                <button type="button" onClick={() => setLinkOpen(true)} className={buttonClass("ghost", "sm")}>Import tickets</button>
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
              </>
            )}
          </div>
          <button type="submit" disabled={busy || !text.trim()} className={buttonClass("primary", "sm")} data-testid="idea-send">
            {turns.length ? "Send" : "Start"}
          </button>
        </div>
      </form>
      {error && (
        <div className="mt-3">
          <Callout variant="error"><p>{error}</p></Callout>
        </div>
      )}
    </div>
  );

  const rail = (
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
      <div className="mt-4 border-t border-line pt-3">
        <p className="text-xs text-fg-muted">{soFar?.can_draft ? soFar.draft_text || "Enough to draft. More answers make it sharper, not slower." : "A few more words and CoderHelm can draft the breakdown."}</p>
        <div className="mt-3 grid">
          <button type="button" disabled={!soFar?.can_draft || busy} onClick={draft} className={buttonClass("primary", "md")} data-testid="draft-breakdown">
            Draft the breakdown
          </button>
        </div>
      </div>
    </SideCard>
  );

  return (
    <>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">{convo}</div>
        <aside className="min-w-0">{rail}</aside>
      </div>
      <Modal
        open={linkOpen}
        onOpenChange={setLinkOpen}
        sheet
        title="Import tickets"
        description="A Jira epic or ticket, or a GitHub issue or milestone. It's linked, not copied."
        onSubmit={(e) => {
          e.preventDefault();
          if (!voyage || !/^https?:\/\//.test(link.trim())) return;
          void run(async () => {
            await voyagesApi.addVoyageSource(voyage.id, { url: link.trim() });
            setAttached((a) => [...a, link.trim()]);
            setLink("");
            setLinkOpen(false);
          });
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
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://acme.atlassian.net/browse/ACME-500" className={`${inputClass} mt-1.5`} />
        </label>
      </Modal>
    </>
  );
}
