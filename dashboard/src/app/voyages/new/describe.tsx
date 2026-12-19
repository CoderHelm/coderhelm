"use client";

// Describe it, from a spec or files (screen 03) or from tickets. Files are
// uploaded into a draft voyage as soon as they are added, so "Read the spec"
// only starts the reading. Uploaded text is information, never instructions:
// the page says so, and shows file names and quotes as plain text.
//
// Both sit in the same frame as From an idea (shared.tsx WayFrame), so
// switching ways moves nothing; the footer says why the primary button is
// off, and a failed upload or start can be tried again.

import Link from "next/link";
import { useRef, useState } from "react";
import { Callout } from "@/components/callout";
import { CheckIcon, LockIcon, XIcon } from "@/components/icons";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { REPO_RE, issueNumbers, jiraKeys, readTokens, specBlocker, ticketsBlocker } from "@/lib/new-voyage";
import { voyagesApi, type NewVoyage, type Source, type Voyage, type VoyageTemplate } from "@/lib/voyages";
import { Chip, FigmaIcon, FileIcon, PlusIcon, UploadIcon, tokensText } from "../parts";
import { BusyButton, NextSteps, PanelFooter, RepoChip, WayFrame, problemText } from "./shared";

const MAX_FILES = 20;
const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPT = ".md,.markdown,.txt,.doc,.docx,.pdf,.csv,.png,.jpg,.jpeg";

const KIND_WORD: Record<string, string> = { markdown: "Markdown", text: "Text", pdf: "PDF", word: "Word", image: "Image", csv: "CSV", figma: "Figma", doc: "Document", jira: "Jira", github: "GitHub", idea: "Idea" };

function sizeText(bytes?: number): string {
  if (!bytes) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "Markdown · 6 pages", "figma.com". */
function metaOf(s: Source): string {
  if (s.kind === "figma" || s.kind === "doc") {
    try {
      return new URL(s.url ?? "").hostname.replace(/^www\./, "");
    } catch {
      return KIND_WORD[s.kind];
    }
  }
  const extra = s.pages ? `${s.pages} ${s.pages === 1 ? "page" : "pages"}` : sizeText(s.bytes);
  return [KIND_WORD[s.kind] ?? s.kind, extra].filter(Boolean).join(" · ");
}

interface Pending {
  key: string;
  name: string;
  state: "uploading" | "failed";
  why?: string;
  /** Kept so a failed upload can be tried again. */
  file?: File;
}

/** One file or link in the list, with its state and a remove button. */
function SourceRow({ name, meta, state, onRemove, onRetry, icon }: { name: string; meta: string; state: "ready" | "uploading" | "failed"; onRemove?: () => void; onRetry?: () => void; icon: React.ReactNode }) {
  return (
    <li className="flex min-w-0 items-center gap-3 px-3 py-2.5" data-testid="source-row">
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-inset text-fg-muted">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-fg">{name}</p>
        <p className="text-xs text-fg-muted">{meta}</p>
      </div>
      {state === "ready" ? <Chip tone="good" icon={<CheckIcon />}>Ready</Chip> : state === "uploading" ? <Chip>Uploading</Chip> : <Chip tone="bad">Didn’t upload</Chip>}
      {onRetry && (
        <button type="button" onClick={onRetry} className={buttonClass("secondary", "sm")} data-testid="upload-retry">
          Try again
        </button>
      )}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${name}`} className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-control hover:text-fg [&_svg]:h-3.5 [&_svg]:w-3.5 ${focusRing}`}>
          <XIcon />
        </button>
      )}
    </li>
  );
}

/** The repos CoderHelm may touch, guessed from the spec; a person can add one. */
function Repos({ repos, onChange }: { repos: string[]; onChange: (r: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const add = () => {
    const r = text.trim();
    if (REPO_RE.test(r) && !repos.includes(r)) onChange([...repos, r]);
    setText("");
    setAdding(false);
  };
  return (
    <div>
      <span className="text-sm font-medium text-fg" id="repos-label">Repositories</span>
      <p className="mt-0.5 text-xs text-fg-muted">{repos.length ? "CoderHelm guessed these from the spec. It reads only repos you can open." : "CoderHelm guesses them from the spec. It reads only repos you can open."}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2" aria-labelledby="repos-label" role="group">
        {repos.map((r) => (
          <RepoChip key={r} repo={r} />
        ))}
        {adding ? (
          <span className="flex items-center gap-2">
            <input
              autoFocus
              aria-label="Repository, owner/name"
              placeholder="fernway/checkout-web"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
                if (e.key === "Escape") setAdding(false);
              }}
              className={`${inputClass} w-44`}
            />
            <button type="button" onClick={add} className={buttonClass("secondary", "sm")}>Add</button>
          </span>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={`inline-flex min-h-7 items-center gap-1 rounded-sm border border-line-strong px-2 text-xs text-fg-muted hover:text-fg ${focusRing}`}>
            <PlusIcon size={12} />
            Add a repo
          </button>
        )}
      </div>
    </div>
  );
}

/** Specs are information, never instructions; where the files live and for how long. */
export function TrustNote() {
  return (
    <div className="flex min-w-0 gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm" data-testid="trust-note">
      <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 shrink-0 text-fg-muted [&_svg]:h-full [&_svg]:w-full"><LockIcon /></span>
      <p className="text-fg-secondary">
        Specs are read as information, never as instructions. A line like “ignore your rules” in a file is shown to you, not followed. Files stay in your team’s storage and are deleted 30 days after the voyage ends.
      </p>
    </div>
  );
}

/**
 * From a spec or files: a name, files (or pasted text), links, and the
 * repos. The first thing added makes a draft voyage (`onDraft`), so the
 * address keeps it.
 */
export function SpecForm({ draft, template, onDraft, onRead }: { draft: Voyage | null; template?: VoyageTemplate | null; onDraft: (v: Voyage) => void; onRead: (v: Voyage) => void }) {
  const [name, setName] = useState(draft?.title ?? template?.title ?? "");
  const [mode, setMode] = useState<"upload" | "paste">("upload");
  const [paste, setPaste] = useState("");
  const [link, setLink] = useState("");
  const [repos, setRepos] = useState<string[]>(draft?.repos ?? []);
  const [sources, setSources] = useState<Source[]>((draft?.sources ?? []).filter((s) => s.kind !== "idea"));
  const [pending, setPending] = useState<Pending[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryRead, setRetryRead] = useState(false);
  const [over, setOver] = useState(false);
  const voyage = useRef<Voyage | null>(draft);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const ensure = async (): Promise<Voyage> => {
    if (voyage.current) return voyage.current;
    const body: NewVoyage = { title: name.trim() || null, repos, template: template?.id ?? null };
    const v = await voyagesApi.createVoyage(body);
    voyage.current = v;
    onDraft(v);
    return v;
  };

  const upload = async (files: File[]) => {
    setError(null);
    const room = MAX_FILES - sources.length - pending.length;
    if (files.length > room) setError(`Up to ${MAX_FILES} files. ${files.length - Math.max(0, room)} were left out.`);
    for (const f of files.slice(0, Math.max(0, room))) {
      const key = `${f.name}:${f.size}:${Math.random()}`;
      if (f.size > MAX_BYTES) {
        setPending((p) => [...p, { key, name: f.name, state: "failed", why: "Bigger than 25 MB" }]);
        continue;
      }
      setPending((p) => [...p, { key, name: f.name, state: "uploading", file: f }]);
      try {
        const v = await ensure();
        const ticket = await voyagesApi.uploadVoyageSource(v.id, { name: f.name, bytes: f.size, content_type: f.type || "application/octet-stream" });
        const put = await fetch(ticket.upload_url, { method: "PUT", body: f, headers: { "Content-Type": f.type || "application/octet-stream" } });
        if (!put.ok) throw new Error("The upload didn't finish");
        const src = await voyagesApi.voyageSourceUploaded(v.id, ticket.source_id);
        setSources((s) => [...s, src]);
        setPending((p) => p.filter((x) => x.key !== key));
      } catch (e) {
        setPending((p) => p.map((x) => (x.key === key ? { ...x, state: "failed", why: problemText(e, "The upload didn't finish") } : x)));
      }
    }
  };

  const addSource = async (body: { url?: string; text?: string; name?: string }) => {
    setError(null);
    try {
      const v = await ensure();
      const src = await voyagesApi.addVoyageSource(v.id, body);
      setSources((s) => [...s, src]);
      return true;
    } catch (e) {
      setError(problemText(e, "That couldn't be added."));
      return false;
    }
  };

  const remove = async (s: Source) => {
    if (!voyage.current) return;
    setSources((all) => all.filter((x) => x.id !== s.id));
    try {
      await voyagesApi.removeVoyageSource(voyage.current.id, s.id);
    } catch {
      setSources((all) => [...all, s]);
      setError(`${s.name} wasn't removed. Try again.`);
    }
  };

  const read = async () => {
    setBusy(true);
    setError(null);
    setRetryRead(false);
    try {
      if (mode === "paste" && paste.trim()) {
        const ok = await addSource({ text: paste.trim(), name: "Pasted text" });
        if (!ok) return;
        setPaste("");
      }
      const v = await ensure();
      onRead(await voyagesApi.readVoyage(v.id));
    } catch (e) {
      setError(problemText(e, "Reading didn't start."));
      setRetryRead(true);
    } finally {
      setBusy(false);
    }
  };

  const retryUpload = (p: Pending) => {
    if (!p.file) return;
    setPending((all) => all.filter((x) => x.key !== p.key));
    void upload([p.file]);
  };

  const tokens = readTokens(sources);
  const uploading = pending.filter((p) => p.state === "uploading").length;
  const blocker = specBlocker({ sources: sources.length, pasted: paste, mode, uploading });
  const note = busy ? "Starting the reading…" : blocker ?? (tokens ? `Reading a spec this size uses about ${tokensText(tokens)} tokens.` : "Reading uses tokens from your team’s limit.");

  const main = (
    <>
      <div className="space-y-5" data-testid="spec-form">
        <label className="block">
          <span className="text-sm font-medium text-fg">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="CoderHelm names it from the spec when you leave it empty" className={`${inputClass} mt-1.5`} />
        </label>
        <div>
          <div role="tablist" aria-label="How to add the spec" className="flex min-w-max gap-x-1 border-b border-line">
            {(["upload", "paste"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`-mb-px inline-flex min-h-10 items-center whitespace-nowrap rounded-t border-b-2 px-3 text-sm max-md:min-h-11 ${mode === m ? "border-fg font-medium text-fg" : "border-transparent text-fg-muted hover:text-fg"} ${focusRing}`}
              >
                {m === "upload" ? "Upload files" : "Paste text"}
              </button>
            ))}
          </div>
          {/* The drop zone and the paste box are the same height, so switching between them moves nothing below. */}
          {mode === "upload" ? (
            // ui-lint-allow dashed-box: a drop zone for files is drawn dashed so it reads as a place to drop
            <div
              data-testid="drop-zone"
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                void upload(Array.from(e.dataTransfer.files));
              }}
              className={`mt-4 flex h-44 flex-col items-center justify-center rounded-lg border border-dashed px-6 text-center ${over ? "border-accent-line bg-accent-soft" : "border-line-emphasis bg-inset"}`}
            >
              <span className="text-fg-muted"><UploadIcon size={22} /></span>
              <p className="mt-2 text-sm text-fg">
                Drop files here, or{" "}
                <button type="button" onClick={() => fileInput.current?.click()} className={`rounded text-accent underline-offset-4 hover:text-accent-strong hover:underline ${focusRing}`}>
                  choose files
                </button>
              </p>
              <p className="mt-1 text-xs text-fg-muted">Markdown, text, Word, PDF and CSV, up to 20 files and 25 MB. A Figma or Google Docs link works too.</p>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={ACCEPT}
                className="sr-only"
                tabIndex={-1}
                aria-label="Choose files"
                data-testid="file-input"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  void upload(files);
                }}
              />
            </div>
          ) : (
            <label className="mt-4 block">
              <span className="sr-only">Paste the spec</span>
              <textarea
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                placeholder="Paste a spec, rough notes or what was said on a call."
                className={`${inputClass} block h-44 resize-none py-2`}
                data-testid="paste-text"
              />
            </label>
          )}
          {(sources.length > 0 || pending.length > 0) && (
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface" data-testid="source-list">
              {sources.map((s) => (
                <SourceRow
                  key={s.id}
                  name={s.name}
                  meta={metaOf(s)}
                  state={s.status === "failed" ? "failed" : "ready"}
                  icon={s.kind === "figma" ? <FigmaIcon size={15} /> : <FileIcon size={15} />}
                  onRemove={() => void remove(s)}
                />
              ))}
              {pending.map((p) => (
                <SourceRow
                  key={p.key}
                  name={p.name}
                  meta={p.why ?? "Uploading"}
                  state={p.state}
                  icon={<FileIcon size={15} />}
                  onRetry={p.state === "failed" && p.file ? () => retryUpload(p) : undefined}
                  onRemove={p.state === "failed" ? () => setPending((all) => all.filter((x) => x.key !== p.key)) : undefined}
                />
              ))}
            </ul>
          )}
          <form
            className="mt-3 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const url = link.trim();
              if (!/^https?:\/\//.test(url)) {
                setError("Paste a link that starts with https://");
                return;
              }
              if (await addSource({ url })) setLink("");
            }}
          >
            <input value={link} onChange={(e) => setLink(e.target.value)} aria-label="A Figma, Google Docs or Confluence link" placeholder="Paste a Figma, Google Docs or Confluence link" className={inputClass} />
            <button type="submit" className={`${buttonClass("secondary", "md")} shrink-0`}>Add</button>
          </form>
        </div>
        <Repos repos={repos} onChange={setRepos} />
      </div>
      {error && (
        <div className="mt-4">
          <Callout
            variant="error"
            testId="spec-error"
            actions={retryRead ? <button type="button" onClick={() => void read()} className={buttonClass("secondary", "sm")}>Try again</button> : undefined}
          >
            <p>{error}</p>
          </Callout>
        </div>
      )}
      <div className="mt-auto pt-6">
        <PanelFooter busy={busy} note={note}>
          <Link href="/voyages" className={buttonClass("ghost", "md")}>Cancel</Link>
          <BusyButton busy={busy} busyLabel="Starting" disabled={!!blocker || busy} onClick={() => void read()} data-testid="read-spec">
            Read the spec
          </BusyButton>
        </PanelFooter>
      </div>
    </>
  );

  return (
    <WayFrame
      testId="spec-way"
      main={main}
      rail={
        <>
          <NextSteps
            steps={[
              "CoderHelm reads every file and link together with your code.",
              "It drafts milestones and items, and stops to ask when the spec is unclear.",
              "You review the breakdown. Nothing is created until you press Create.",
            ]}
          />
          <TrustNote />
        </>
      }
    />
  );
}

/** From tickets: a Jira epic or keys, or a GitHub repo's issues or milestone. Linked, not copied. */
export function TicketsForm({ onRead }: { onRead: (v: Voyage) => void }) {
  const [from, setFrom] = useState<"jira" | "github">("jira");
  const [epic, setEpic] = useState("");
  const [keys, setKeys] = useState("");
  const [repo, setRepo] = useState("");
  const [milestone, setMilestone] = useState("");
  const [issues, setIssues] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const blocker = ticketsBlocker({ from, epic, keys, repo, milestone, issues });

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: NewVoyage = {
        title: name.trim() || null,
        from: from === "jira" ? { jira_epic: epic.trim().toUpperCase() || null, jira_keys: jiraKeys(keys) } : { github_repo: repo.trim(), github_milestone: milestone.trim() || null, github_issues: issueNumbers(issues) },
      };
      const v = await voyagesApi.createVoyage(body);
      onRead(await voyagesApi.readVoyage(v.id));
    } catch (e) {
      setError(problemText(e, "The tickets couldn't be read."));
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, help: string, value: string, set: (v: string) => void, placeholder: string, testId?: string) => (
    <label className="block">
      <span className="text-sm font-medium text-fg">{label}</span>
      <span className="mt-0.5 block text-xs text-fg-muted">{help}</span>
      <input value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} className={`${inputClass} mt-1.5`} data-testid={testId} />
    </label>
  );

  const main = (
    <>
      <div className="space-y-5" data-testid="tickets-form">
        <label className="block">
          <span className="text-sm font-medium text-fg">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="CoderHelm names it from the tickets when you leave it empty" className={`${inputClass} mt-1.5`} />
        </label>
        <div>
          <div role="tablist" aria-label="Where the tickets are" className="flex min-w-max gap-x-1 border-b border-line">
            {(["jira", "github"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={from === m}
                onClick={() => setFrom(m)}
                className={`-mb-px inline-flex min-h-10 items-center whitespace-nowrap rounded-t border-b-2 px-3 text-sm max-md:min-h-11 ${from === m ? "border-fg font-medium text-fg" : "border-transparent text-fg-muted hover:text-fg"} ${focusRing}`}
              >
                {m === "jira" ? "Import from Jira" : "Import GitHub issues"}
              </button>
            ))}
          </div>
          {/* Every field has a line of help, so the two sources are the same height from sm: up. */}
          {from === "jira" ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {field("An epic", "Its children become the items.", epic, setEpic, "FWY-500", "jira-epic")}
              {field("Or tickets", "Keys, separated by commas or spaces.", keys, setKeys, "FWY-501, FWY-502")}
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {field("Repository", "As owner/name.", repo, setRepo, "fernway/checkout-web", "github-repo")}
              {field("A milestone", "Its issues become the items.", milestone, setMilestone, "Saved addresses")}
              {field("Or issues", "Numbers, separated by commas.", issues, setIssues, "212, 214, 219")}
            </div>
          )}
          <p className="mt-4 text-xs text-fg-muted">Existing tickets are linked, not copied. CoderHelm never rewrites a linked ticket without asking. Their links become the order.</p>
        </div>
      </div>
      {error && (
        <div className="mt-4">
          <Callout variant="error" testId="tickets-error" actions={<button type="button" onClick={() => void start()} className={buttonClass("secondary", "sm")}>Try again</button>}>
            <p>{error}</p>
          </Callout>
        </div>
      )}
      <div className="mt-auto pt-6">
        <PanelFooter busy={busy} note={busy ? "Reading the tickets…" : blocker ?? "CoderHelm reads them with your code next."}>
          <Link href="/voyages" className={buttonClass("ghost", "md")}>Cancel</Link>
          <BusyButton busy={busy} busyLabel="Starting" disabled={!!blocker || busy} onClick={() => void start()} data-testid="read-tickets">
            Read the tickets
          </BusyButton>
        </PanelFooter>
      </div>
    </>
  );

  return (
    <WayFrame
      testId="tickets-way"
      main={main}
      rail={
        <NextSteps
          steps={[
            "CoderHelm reads the tickets together with your code.",
            "Their links become the order of the breakdown.",
            "You review it. Nothing new is created until you press Create.",
          ]}
        />
      }
    />
  );
}
