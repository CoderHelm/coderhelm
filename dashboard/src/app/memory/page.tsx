"use client";

import { useCan } from "@/hooks/use-can";
import { useKept } from "@/lib/kept";
import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { InlineMarkdown, Markdown } from "@/components/markdown";
import {
  api,
  type AgentProfile,
  type MemoryFilters,
  type MemoryItem,
  type MemoryPreview,
  type Repo,
} from "@/lib/api";
import { Callout } from "@/components/callout";
import { Modal, modalActions } from "@/components/modal";
import { RepoCombobox } from "@/components/repo-combobox";
import { Chip, List, ListEmpty, ListError, ListRow, ListSection, ListSkeleton, ListToolbar, MoreMenu, SortSelect, useListParams } from "@/components/list";
import { Select } from "@/components/select";
import { Problem } from "@/components/problem";
import { SettingsDisclosure } from "@/components/settings";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { ChatIcon, CodeIcon, MemoryIcon, PinIcon, PlannerIcon, ReviewerIcon, ShieldCheckIcon, WarningIcon } from "@/components/icons";
import { Page, PageHeader, SectionHeading } from "@/components/page";
import { focusRing, inputClass, linkButton, primaryButton, secondaryButton } from "@/components/ui";
import { ProposalReview } from "./proposals";

// What each memory can be about, in the order they're shown. Mirrors the
// platform's memory_meta::TOPICS.
const TOPICS: { value: string; label: string; hint: string }[] = [
  { value: "procedure", label: "How things are done here", hint: "Steps, commands and conventions to follow." },
  { value: "code-style", label: "Code style", hint: "How code in this repo is written." },
  { value: "architecture", label: "How the code is built", hint: "Where things live and how parts fit." },
  { value: "anti-pattern", label: "Things to avoid", hint: "Mistakes that were made before." },
  { value: "correction", label: "Corrections", hint: "Something it got wrong and the right answer." },
  { value: "learned", label: "Other things it learned", hint: "Anything else." },
];
const topicLabel = (t?: string) => TOPICS.find((x) => x.value === t)?.label ?? "Other things it learned";

const AGENT_ICON: Record<AgentProfile["id"], ReactNode> = {
  reviewer: <ReviewerIcon />,
  planner: <PlannerIcon />,
  coder: <CodeIcon />,
  feedback: <ChatIcon />,
  stop_judge: <ShieldCheckIcon />,
};

/** "Uses this repo's memories" with how many it was handed lately. */
function memoryUse(p: AgentProfile): string {
  if (!p.uses_repo_memory) return "Doesn't use repo memories";
  const n = p.memory_uses ?? 0;
  return n === 0
    ? "Uses this repo's memories · none needed in 30 days"
    : `Uses this repo's memories · ${n} used in 30 days`;
}

type Show = "all" | "pinned" | "run" | "person";
type Sort = "newest" | "most_used";

/** A select that sits in a list toolbar. */



function errorText(e: unknown, fallback: string) {
  const m = e instanceof Error ? e.message : "";
  return m || fallback;
}

function day(value: string | number | undefined): string {
  if (!value) return "";
  const ms = typeof value === "number" ? (value > 1e15 ? value / 1000 : value) : Date.parse(value);
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

function where(m: MemoryItem): string {
  const o = m.origin;
  if (!o) return "Learned on a ticket";
  if (o.source === "person") return o.added_by ? `Added by ${o.added_by}` : "Added by a person";
  return o.title ? `Learned on “${o.title}”` : "Learned on a ticket";
}

export default function MemoryPageWithParams() {
  return (
    <Suspense fallback={<Page><PageHeader title="Memory" /><div className="mt-6"><ListSkeleton rows={3} label="Loading memories" /></div></Page>}>
      <MemoryPage />
    </Suspense>
  );
}

const SHOWS: Show[] = ["all", "pinned", "run", "person"];

function MemoryPage() {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [reposError, setReposError] = useState("");
  const [reposAttempt, setReposAttempt] = useState(0);
  // The address holds the repo and the list's filters, so a view can be shared.
  const [params, setParams] = useListParams({ repo: "", q: "", show: "all", sort: "newest", topic: "" });
  const [firstRepo, setFirstRepo] = useState("");
  const repo = params.repo || firstRepo;
  const { can } = useCan();
  const isAdmin = can("memory");

  const [profiles, setProfiles] = useState<AgentProfile[] | null>(null);
  const [profilesError, setProfilesError] = useState("");
  const [openAgent, setOpenAgent] = useState<AgentProfile["id"] | null>(null);

  const [memories, setMemories] = useKept<MemoryItem[] | null>("memory", null);
  const [total, setTotal] = useState(0);
  const [listError, setListError] = useState("");
  const show: Show = (SHOWS as string[]).includes(params.show) ? (params.show as Show) : "all";
  const topic = TOPICS.some((t) => t.value === params.topic) ? params.topic : "";
  const sort: Sort = params.sort === "most_used" ? "most_used" : "newest";
  const query = params.q.trim();
  const clearFilters = () => setParams({ q: "", show: "all", topic: "" });
  const [teaching, setTeaching] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
  }, []);

  useEffect(() => {
    setRepos(null);
    setReposError("");
    api
      .listRepos()
      .then(({ repos }) => {
        const enabled = repos.filter((r) => r.enabled);
        setRepos(enabled);
        if (enabled.length > 0) setFirstRepo(enabled[0].name);
      })
      // A failed request is not "no repositories": say so and offer a retry.
      .catch((e) => setReposError(errorText(e, "The request failed.")));
  }, [reposAttempt]);

  useEffect(() => {
    if (!repo) return;
    setProfiles(null);
    setProfilesError("");
    api
      .getAgentProfiles(repo)
      .then((r) => setProfiles(r.profiles))
      .catch((e) => setProfilesError(errorText(e, "The request failed.")));
  }, [repo, reload]);

  const loadMemories = useCallback(async () => {
    if (!repo) return;
    setListError("");
    const filters: MemoryFilters = { sort };
    if (show === "pinned") filters.pinned = true;
    if (show === "run" || show === "person") filters.source = show;
    if (topic) filters.topic = topic;
    try {
      const r = await api.listMemories(repo, 1, 100, query || undefined, undefined, filters);
      setMemories(r.memories);
      setTotal(r.total);
    } catch (e) {
      setMemories([]);
      setListError(errorText(e, "The request failed."));
    }
  }, [repo, show, topic, sort, query]);

  useEffect(() => {
    setMemories(null);
    loadMemories();
  }, [loadMemories, reload]);

  const refresh = () => setReload((n) => n + 1);

  const togglePin = async (m: MemoryItem) => {
    try {
      await api.updateMemory(m.id, { repo, pinned: !m.pinned });
      toast(m.pinned ? "Unpinned" : "Pinned: it now reaches the planner and coding agent on every ticket");
      refresh();
    } catch (e) {
      toast(errorText(e, "Couldn't change the pin. Try again."));
    }
  };

  const forget = async (m: MemoryItem) => {
    const ok = await confirm({
      title: "Forget this memory?",
      message: `CoderHelm will stop using it on ${repo}. This can't be undone.\n\n“${m.content.slice(0, 200)}${m.content.length > 200 ? "…" : ""}”`,
      confirmLabel: "Forget it",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.deleteMemory(m.id, repo);
      toast("Forgotten");
      refresh();
    } catch (e) {
      toast(errorText(e, "Couldn't forget it. Try again."));
    }
  };

  const save = async (m: MemoryItem, content: string, newTopic: string) => {
    await api.updateMemory(m.id, { repo, content: content !== m.content ? content : undefined, topic: newTopic !== m.topic ? newTopic : undefined });
    toast("Saved");
    refresh();
  };

  const grouped = useMemo(() => {
    if (!memories) return [];
    if (sort === "most_used" || topic || query) return [{ topic: "", items: memories }];
    const by = new Map<string, MemoryItem[]>();
    for (const m of memories) {
      const key = m.topic || "learned";
      by.set(key, [...(by.get(key) ?? []), m]);
    }
    return TOPICS.filter((t) => by.has(t.value)).map((t) => ({ topic: t.value, items: by.get(t.value)! }));
  }, [memories, sort, topic, query]);

  const filtered = show !== "all" || !!topic || !!query;
  const agent = profiles?.find((p) => p.id === openAgent) ?? null;

  return (
    <Page>
      <PageHeader
        title="Memory"
        lead="What CoderHelm knows about each repository, where it learned it, and what each agent actually uses."
        actions={isAdmin && repo ? (
          <button type="button" onClick={() => setTeaching(true)} className={primaryButton}>
            Teach it something
          </button>
        ) : undefined}
      />

      {reposError ? (
        <div className="mt-6">
          <Callout variant="error" title="We couldn't load your repositories">
            <p>{reposError}</p>
            <p><button type="button" onClick={() => setReposAttempt((n) => n + 1)} className={linkButton}>Try again</button></p>
          </Callout>
        </div>
      ) : repos === null ? (
        <div className="mt-6"><Skeleton className="h-10 w-64" /></div>
      ) : repos.length === 0 ? (
        <div className="mt-6">
          <Callout variant="neutral" title="No repositories yet">
            <p>Turn on a repository in Settings. CoderHelm starts remembering things about it after its first finished ticket.</p>
          </Callout>
        </div>
      ) : (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <label htmlFor="memory-repo" className="text-sm text-fg-muted">Repository</label>
          <RepoCombobox
            id="memory-repo"
            repos={repos}
            selected={repo}
            onSelect={(name) => { setParams({ repo: name }); setOpenAgent(null); }}
            className="w-full sm:w-80"
          />
        </div>
      )}

      {repo && (
        <>
          {/* ── Test what it would remember ──────────────────── */}
          <div className="mt-6">
            <SettingsDisclosure summary="Test it: see what CoderHelm would remember for a ticket">
              <TryIt repo={repo} />
            </SettingsDisclosure>
          </div>

          {/* ── Suggested by local runs: the review list ─────── */}
          <ProposalReview repo={repo} canDecide={isAdmin} onKept={refresh} />

          {/* ── Memories ─────────────────────────────────────── */}
          <div className="mt-6">
            <ListSection
              id="memories"
              title="Memories"
              count={memories !== null && !listError ? total : undefined}
              description="Pinned memories are used on every ticket; the others when they're relevant to it (the five closest)."
            >
              <ListToolbar
                className="mb-4"
                search={{ value: params.q, onChange: (v) => setParams({ q: v }, { replace: true }), placeholder: "Search memories" }}
                actions={
                  // Topic and sort stay together, on every width.
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      aria-label="Topic"
                      value={topic}
                      onChange={(v) => setParams({ topic: v })}
                      options={[{ value: "", label: "Every topic" }, ...TOPICS.map((t) => ({ value: t.value, label: t.label }))]}
                      className="w-40 bg-raised"
                    />
                    <SortSelect
                      value={sort}
                      onChange={(v) => setParams({ sort: v })}
                      options={[{ value: "newest", label: "Newest" }, { value: "most_used", label: "Most used" }]}
                    />
                  </div>
                }
                status={{
                  label: "Show",
                  value: show,
                  onChange: (v) => setParams({ show: v }),
                  options: [
                    { value: "all", label: "All" },
                    { value: "pinned", label: "Pinned", tone: "waiting" },
                    { value: "run", label: "From tickets" },
                    { value: "person", label: "From people" },
                  ],
                }}
                onClear={filtered ? clearFilters : undefined}
              />

              {listError ? (
                <ListError title="We couldn't load the memories" onRetry={refresh}>
                  {listError} Your agents still use them.
                </ListError>
              ) : memories === null ? (
                <ListSkeleton rows={3} label="Loading memories" />
              ) : memories.length === 0 ? (
                filtered ? (
                  <ListEmpty title="Nothing matches." onClear={clearFilters} />
                ) : (
                  <ListEmpty
                    title={`Nothing remembered about ${repo} yet`}
                    action={isAdmin ? <button type="button" onClick={() => setTeaching(true)} className={secondaryButton}>Teach it something</button> : undefined}
                  >
                    After each ticket it finishes here, CoderHelm saves up to five things it learned: conventions, mistakes to avoid,
                    where things live. You can also teach it directly, and pin what should always apply.
                  </ListEmpty>
                )
              ) : (
                <div className="flex flex-col gap-6">
                  {grouped.map((g) => {
                    const rows = (
                      <List label={g.topic ? topicLabel(g.topic) : "Memories"}>
                        {g.items.map((m) => (
                          <MemoryCard
                            key={m.id}
                            m={m}
                            showTopic={!g.topic}
                            isAdmin={isAdmin}
                            onPin={() => togglePin(m)}
                            onForget={() => forget(m)}
                            onSave={(c, t) => save(m, c, t)}
                          />
                        ))}
                      </List>
                    );
                    return g.topic ? (
                      <ListSection key={g.topic} id={`topic-${g.topic}`} title={topicLabel(g.topic)} count={g.items.length}>
                        {rows}
                      </ListSection>
                    ) : (
                      <div key="all">{rows}</div>
                    );
                  })}
                  {total > memories.length && (
                    <p className="text-sm text-fg-muted">Showing the first {memories.length} of {total}. Search or filter to find the rest.</p>
                  )}
                </div>
              )}
            </ListSection>
          </div>
          {/* ── Who uses memory ───────────────────────────────── */}
          <section aria-labelledby="agents-heading" className="mt-10">
            <SectionHeading id="agents-heading" className="mb-3">Who uses memory</SectionHeading>
            {profilesError ? (
              <Problem title="Couldn't load the agents" onRetry={refresh} details={profilesError}>
                Your agents still use their memories. Try again in a moment.
              </Problem>
            ) : profiles === null ? (
              <Skeleton className="h-24" />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line bg-control sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" data-testid="memory-agents">
                  {profiles.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      aria-expanded={openAgent === p.id}
                      aria-controls="agent-profile"
                      title={p.role}
                      onClick={() => setOpenAgent(openAgent === p.id ? null : p.id)}
                      className={`flex min-w-0 flex-col justify-start p-4 text-left transition-colors motion-reduce:transition-none ${
                        openAgent === p.id ? "bg-control" : "bg-canvas hover:bg-raised"
                      } ${focusRing}`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="shrink-0 text-fg-muted" aria-hidden="true">{AGENT_ICON[p.id]}</span>
                        <span className="truncate text-sm font-medium text-fg">{p.name}</span>
                      </span>
                      <span className="mt-2 block text-xs text-fg-muted">
                        <span className="text-base font-semibold tabular-nums text-fg">{p.activity_count}</span> {p.activity_label}
                      </span>
                      <span className={`mt-1 block text-xs ${p.uses_repo_memory ? "text-good/90" : "text-fg-muted"}`}>
                        {memoryUse(p)}
                      </span>
                    </button>
                  ))}
                </div>
                {agent && <AgentDetail agent={agent} />}
              </>
            )}
          </section>

        </>
      )}

      {teaching && repo && (
        <TeachDialog
          repo={repo}
          onClose={() => setTeaching(false)}
          onSaved={() => { setTeaching(false); toast("Remembered"); refresh(); }}
        />
      )}
    </Page>
  );
}

function AgentDetail({ agent }: { agent: AgentProfile }) {
  return (
    <div id="agent-profile" role="region" aria-label={`${agent.name} profile`} className="mt-3 rounded-lg border border-line-strong bg-raised p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-control text-fg-secondary" aria-hidden="true">{AGENT_ICON[agent.id]}</span>
        <h3 className="text-lg font-semibold">{agent.name}</h3>
      </div>
      {agent.uses_repo_memory && (
        <p className="mt-2 text-sm text-fg-muted" data-testid="agent-memory-use">
          {(agent.memory_uses ?? 0) === 0
            ? "Reads this repo's memories on each task. None were relevant enough to use in the last 30 days."
            : `Used ${agent.memory_uses} of this repo's memories in the last 30 days, over ${agent.memory_reads ?? 0} task${(agent.memory_reads ?? 0) === 1 ? "" : "s"}.`}
        </p>
      )}
      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-fg">What it knows</h4>
          <dl className="mt-2 flex flex-col gap-3">
            {agent.knows.map((k) => (
              <div key={k.label}>
                <dt className="text-sm text-fg">{k.label}</dt>
                <dd className="mt-0.5 text-sm text-fg-muted">{k.detail}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-fg">What it learned</h4>
          {agent.learned.length === 0 ? (
            <p className="mt-2 text-sm text-fg-muted">
              {agent.id === "feedback"
                ? "Nothing yet. When a person asks for a change it makes, the preference behind it is remembered here."
                : agent.id === "stop_judge"
                  ? "It learns from the decisions people overturn, not from memories of its own."
                  : agent.id === "reviewer"
                  ? "No notes on its reviews yet. Rate a review with a note and it reads it before the next ones."
                  : "Nothing yet. It learns as it finishes tickets here."}
            </p>
          ) : (
            <ul className="mt-2 flex flex-col gap-3">
              {agent.learned.map((l, i) => (
                <li key={i} className="rounded-md border border-line bg-inset p-3">
                  <p className="text-sm text-fg">{l.text}</p>
                  <p className="mt-1 text-xs text-fg-muted">
                    {l.link ? <a href={l.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-fg-secondary">{l.source}</a> : l.source}
                    {day(l.at) && <><span aria-hidden="true"> · </span>{day(l.at)}</>}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="mt-6">
        <h4 className="text-sm font-semibold text-fg">Recent work</h4>
        {agent.recent.length === 0 ? (
          <p className="mt-2 text-sm text-fg-muted">Nothing on this repository yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line rounded-md border border-line">
            {agent.recent.map((r, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-2 text-sm">
                <span className="min-w-0 text-fg">
                  {r.link ? <a href={r.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-fg">{r.title || "Untitled"}</a> : r.title || "Untitled"}
                </span>
                <span className="text-xs text-fg-muted">{r.outcome}{day(r.at) && <> · {day(r.at)}</>}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function MemoryCard({
  m,
  showTopic,
  isAdmin,
  onPin,
  onForget,
  onSave,
}: {
  m: MemoryItem;
  showTopic: boolean;
  isAdmin: boolean;
  onPin: () => void;
  onForget: () => void;
  onSave: (content: string, topic: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(m.content);
  const [topic, setTopic] = useState(m.topic || "learned");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      await onSave(content.trim(), topic);
      setEditing(false);
    } catch (e) {
      setError(errorText(e, "Couldn't save. Try again."));
    } finally {
      setSaving(false);
    }
  };

  const uses = m.uses ?? 0;
  const long = m.content.length > 140;
  return (
    <ListRow
      testId="memory"
      status={{ tone: m.pinned ? "waiting" : m.origin?.source === "person" ? "neutral" : "muted" }}
      title={<span className="line-clamp-3 whitespace-normal">{<InlineMarkdown>{m.content}</InlineMarkdown>}</span>}
      titleText={m.content}
      meta={[
        showTopic ? <span key="topic" className="text-fg-muted">{topicLabel(m.topic)}</span> : null,
        `${where(m)}${day(m.created_at) ? `, ${day(m.created_at)}` : ""}`,
        m.origin?.edited_by ? `Edited by ${m.origin.edited_by}` : null,
        uses === 0
          ? "Not used yet"
          : `Used ${uses} time${uses === 1 ? "" : "s"}${m.last_used?.title ? `, last on “${m.last_used.title}”` : ""}${day(m.last_used?.at) ? ` ${day(m.last_used?.at)}` : ""}`,
      ]}
      chips={
        m.pinned || m.flagged ? (
          <>
            {m.pinned && (
              <Chip tone="waiting">
                <PinIcon /> Pinned
              </Chip>
            )}
            {m.flagged && (
              <Chip tone="attention">
                <WarningIcon /> May be out of date
              </Chip>
            )}
          </>
        ) : undefined
      }
      actions={
        isAdmin && !editing ? (
          <MoreMenu
            compact
            label="Memory actions"
            buttonLabel="Actions for this memory"
            items={[
              { label: m.pinned ? "Unpin" : "Pin", onSelect: onPin },
              { label: "Edit", onSelect: () => setEditing(true) },
              { label: "Forget", danger: true, onSelect: onForget },
            ]}
          />
        ) : undefined
      }
      details={long && !editing ? <Markdown>{m.content}</Markdown> : undefined}
      detailsLabel="Full text"
    >
      {m.flagged && !editing && (
        <p className="mt-2 text-sm text-warn-strong/90" data-testid="memory-flagged">
          A review found the code says otherwise: {m.flagged.note}
          {m.flagged.link && (
            <>
              {" "}
              <a href={m.flagged.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-warn-strong">See the pull request</a>
            </>
          )}
          . Edit it or forget it if it no longer holds.
        </p>
      )}
      {editing && (
        <div className="mt-3 flex flex-col gap-3">
          <label className="sr-only" htmlFor={`edit-${m.id}`}>Memory</label>
          <textarea id={`edit-${m.id}`} value={content} onChange={(e) => setContent(e.target.value)} rows={3} maxLength={1000} className={inputClass} />
          <div className="flex flex-wrap items-center gap-3">
            <Select
              aria-label="Topic for this memory"
              value={topic}
              onChange={setTopic}
              options={TOPICS.map((t) => ({ value: t.value, label: t.label }))}
            />
            <button type="button" onClick={submit} disabled={saving || !content.trim()} className={primaryButton}>{saving ? "Saving…" : "Save"}</button>
            <button type="button" onClick={() => { setEditing(false); setContent(m.content); setTopic(m.topic || "learned"); setError(""); }} className={secondaryButton}>Cancel</button>
          </div>
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        </div>
      )}
    </ListRow>
  );
}

function TryIt({ repo }: { repo: string }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<MemoryPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setResult(null); setError(""); }, [repo]);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      setResult(await api.previewMemoryRecall(repo, text));
    } catch (e) {
      setResult(null);
      setError(errorText(e, "The request failed."));
    } finally {
      setBusy(false);
    }
  };

  const nothing = result && result.pinned.length === 0 && result.recalled.length === 0;
  return (
    <section aria-label="What would it remember for a ticket?">
      <div>
        <label htmlFor="try-text" className="text-sm text-fg-secondary">Describe a ticket, the way someone would write it</label>
        <textarea
          id="try-text"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="For example: the checkout page shows the wrong total after a coupon"
          className={`${inputClass} mt-2`}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={run} disabled={busy || !text.trim()} className={secondaryButton}>{busy ? "Looking…" : "Show what it would remember"}</button>
          <span className="text-xs text-fg-muted">The planner and coding agent get exactly this. Nothing is saved.</span>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
        {result && (
          <div className="mt-4" aria-live="polite">
            {nothing ? (
              <p className="text-sm text-fg-muted">Nothing it remembers is close enough to this ticket, so it would start fresh.</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {result.pinned.map((m) => (
                  <li key={m.id} className="rounded-md border border-line bg-inset p-3">
                    <p className="text-sm text-fg">{m.content}</p>
                    <p className="mt-1 text-xs text-warn">Pinned, so always included</p>
                  </li>
                ))}
                {result.recalled.map(({ memory: m, score, similarity }) => (
                  <li key={m.id} className="rounded-md border border-line bg-inset p-3">
                    <p className="text-sm text-fg">{m.content}</p>
                    <p className="mt-1 text-xs text-fg-muted">{topicLabel(m.topic)} · {where(m)} · match {Math.round(Math.min(1, similarity ?? score / 0.08) * 100)}%</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function TeachDialog({ repo, onClose, onSaved }: { repo: string; onClose: () => void; onSaved: () => void }) {
  const [content, setContent] = useState("");
  const [topic, setTopic] = useState("procedure");
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    setError("");
    try {
      await api.createMemory({ repo, content: content.trim(), topic, pinned });
      onSaved();
    } catch (e) {
      setError(errorText(e, "Couldn't save it. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title={`Teach CoderHelm something about ${repo}`}
      description="One fact or rule per memory works best, written the way you'd tell a new teammate."
      testId="teach-dialog"
      onSubmit={submit}
      footer={
        <div className={modalActions}>
          <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
          <button type="submit" disabled={saving || !content.trim()} className={primaryButton}>{saving ? "Saving…" : "Remember this"}</button>
        </div>
      }
    >
      <label htmlFor="teach-text" className="block text-sm text-fg-secondary">What should it remember?</label>
      <textarea
        id="teach-text"
        autoFocus
        rows={4}
        maxLength={1000}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="For example: run the unit tests with pnpm test:unit; the e2e suite needs staging."
        className={`${inputClass} mt-2`}
      />
      <p className="mt-1 text-right text-xs text-fg-muted">{content.length} / 1000</p>
      <label htmlFor="teach-topic" className="mt-2 block text-sm text-fg-secondary">Topic</label>
      <Select
        id="teach-topic"
        value={topic}
        onChange={setTopic}
        options={TOPICS.map((t) => ({ value: t.value, label: `${t.label}: ${t.hint}` }))}
        className="mt-2 w-full"
      />
      <label className="mt-4 flex items-start gap-2 text-sm text-fg-secondary">
        <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="mt-1" />
        <span>Pin it: the planner and coding agent get it on every ticket, not only when it seems relevant.</span>
      </label>
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
    </Modal>
  );
}
