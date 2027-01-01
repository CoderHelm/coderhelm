"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useKept } from "@/lib/kept";
import { useRouter, useSearchParams } from "next/navigation";
import {
  api,
  errorStatus,
  type Learning,
  type LearningBandit,
  type LearningCategory,
  type LearningChange,
} from "@/lib/api";
import { CardSkeleton, ChartSkeleton } from "@/components/skeleton";
import { Tabs } from "@/components/tabs";
import { LearningOverview } from "./overview";
import { WhereItRan } from "./where-it-ran";
import { localApi, type LocalLearning } from "@/lib/local-runs";
import { Examples } from "./examples";
import { ADJUST, agentLabel, changeSentence, keyWords, repoShortNames, SECTIONS, sectionOf } from "./words";
import { LearningHealthSection } from "./health";
import { StrategyBoardSection } from "./strategies";
import { OutcomeLessonsSection, ReviewerAsksSection, ScorecardSection } from "./outcomes";
import { DataTable, type Column } from "@/components/data-table";
import { Problem } from "@/components/problem";
import { Segmented } from "@/components/segmented";
import { ListSkeleton, RepoFilter } from "@/components/list";
import { Callout } from "@/components/callout";
import { Disclosure } from "@/components/disclosure";
import { ChevronRightIcon } from "@/components/icons";
import { StatusPill } from "@/components/status-pill";
import { useConfirm } from "@/components/confirm-dialog";
import { SaveBar } from "@/components/settings";
import { useCan } from "@/hooks/use-can";
import { cardClass, Page, PageHeader, Section } from "@/components/page";
import { buttonClass, focusRing, inputClass, smallSecondaryButton } from "@/components/ui";

// What CoderHelm learned from how its work was received (comments acted on
// or dismissed, ratings, merges, reverts, CI), and every change in its
// behavior that came from it, with the evidence and a way to turn it off.

// Back as far as outcomes are kept (a little over a year).
const DAYS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "182", label: "6 months" },
  { value: "365", label: "1 year" },
  { value: "400", label: "All" },
] as const;
type Days = (typeof DAYS)[number]["value"];



const KIND_LABEL: Record<string, string> = { calibration: "Finding category", variant: "Variant", lesson: "Lesson", retire: "Retired strategy", freeze: "Budget hold" };

// ── Formatting ─────────────────────────────────────────────────────────────

const pct = (v: number) => `${Math.round(v * 100)}%`;
const count = (v: number) => v.toLocaleString();
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}`;
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const shortDay = (day: string) =>
  new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const when = (at: string) => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? at : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

// ── Pieces ─────────────────────────────────────────────────────────────────

/** A table on the shared DataTable: first column wraps, numbers stay narrow, headers wrap, cards where it would not fit. */
function Table({ head, rows, empty, label }: { head: string[]; rows: ReactNode[][]; empty: string; label: string }) {
  const columns: Column<ReactNode[]>[] = head.map((h, i) => ({
    key: `${i}-${h}`,
    header: h,
    cell: (r) => <span className="[overflow-wrap:break-word]">{r[i]}</span>,
    width: i === 0 ? "grow" : "fit",
    align: i === 0 ? "left" : "right",
  }));
  // Never wider than the page: a table with many columns becomes one card
  // per row on narrower screens instead of scrolling sideways.
  return (
    <DataTable
      label={label}
      columns={columns}
      rows={rows}
      rowKey={(_, i) => String(i)}
      cardsBelow={head.length >= 6 ? "xl" : head.length >= 5 ? "lg" : "sm"}
      wrapHeaders
      empty={<p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">{empty}</p>}
    />
  );
}

function AdjustmentPill({ c }: { c: LearningCategory }) {
  if (c.reverted) return <StatusPill tone="neutral">Turned off</StatusPill>;
  const a = ADJUST[c.adjustment] ?? ADJUST.none;
  return <StatusPill tone={a.tone}>{a.label}</StatusPill>;
}

function CategoryName({ c, short }: { c: LearningCategory; short: (repo: string) => string }) {
  return (
    <div className="min-w-0">
      <span className="font-medium">{c.category}</span>
      {c.exempt && (
        <span className="ml-2 align-middle">
          <StatusPill tone="success">Always kept</StatusPill>
        </span>
      )}
      <span className="block text-xs text-fg-muted" title={c.repo}>{short(c.repo)}</span>
      {c.reason && <span className="block text-xs text-fg-muted">{c.reason}</span>}
    </div>
  );
}

function categoryRows(list: LearningCategory[]) {
  const short = repoShortNames(list.map((c) => c.repo));
  return list.map((c) => [
    <CategoryName key="n" c={c} short={short} />,
    count(c.accepted),
    count(c.dismissed),
    count(c.ignored),
    pct(c.accept_rate),
    <AdjustmentPill key="a" c={c} />,
  ]);
}

function Categories({ data }: { data: Learning }) {
  const [sort, setSort] = useState<"acted" | "dismissed">("acted");
  const seen = data.categories.filter((c) => c.accepted + c.dismissed + c.ignored > 0);
  const list =
    sort === "acted"
      ? [...seen].sort((a, b) => b.accept_rate - a.accept_rate || b.accepted - a.accepted)
      : [...seen].sort((a, b) => a.accept_rate - b.accept_rate || b.dismissed - a.dismissed);
  const head = ["Category", "Acted on", "Dismissed", "Left open", "Accept rate", "Change"];
  return (
    <Section
      title="Review comments by category"
      id="categories"
      description={`How people answered the reviewer's comments, per repository. A category changes the reviewer's behavior only after ${plural(data.min_samples, "answer")}. Security and correctness comments are always kept, however often they are dismissed.`}
      actions={
        <Segmented
          label="Sort categories"
          options={[
            { value: "acted", label: "Most acted on" },
            { value: "dismissed", label: "Most dismissed" },
          ]}
          value={sort}
          onChange={setSort}
        />
      }
    >
      <Table label="Review comment categories" head={head} rows={categoryRows(list.slice(0, 12))} empty="No answered comments yet." />
    </Section>
  );
}

/** "style" becomes "Style comments"; other keys are read as words. */
function ChangeItem({
  change,
  labels,
  canManage,
  busy,
  onRevert,
  onRestore,
}: {
  change: LearningChange;
  /** Signal names, the same words as the weights table. */
  labels: Record<string, string>;
  canManage: boolean;
  busy: boolean;
  onRevert: (c: LearningChange) => void;
  onRestore: (c: LearningChange) => void;
}) {
  const refusal = canManage ? undefined : "Only an admin or the owner can turn changes off";
  return (
    <li className={cardClass} data-testid={`change-${change.id}`}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-xs text-fg-muted">
            {KIND_LABEL[change.kind] ?? change.kind} · {change.repo || "All repositories"} · {when(change.at)}
          </p>
          <p className="mt-1 text-sm font-medium text-fg">{changeSentence(change).now}</p>
          <p className="mt-0.5 text-xs text-fg-muted">{changeSentence(change).before}</p>
          <p className="mt-1 text-sm text-fg-muted">{change.reason}</p>
          {change.reverted && (
            <p className="mt-1 text-xs text-fg-muted">
              Turned off{change.reverted_by ? ` by ${change.reverted_by}` : ""}{change.reverted_at ? ` on ${when(change.reverted_at)}` : ""}.
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {change.reverted ? <StatusPill tone="neutral">Turned off</StatusPill> : <StatusPill tone="success">In use</StatusPill>}
          {change.reverted ? (
            <button type="button" className={smallSecondaryButton} disabled={!canManage || busy} title={refusal} onClick={() => onRestore(change)}>
              Turn back on
            </button>
          ) : (
            <button type="button" className={buttonClass("ghost", "sm")} disabled={!canManage || busy} title={refusal} onClick={() => onRevert(change)}>
              Undo this change
            </button>
          )}
        </div>
      </div>
      {change.evidence.length > 0 && (
        <div className="mt-3">
          <Disclosure summary={`Evidence (${plural(change.evidence.length, "outcome")})`}>
            <ul className="space-y-1.5">
              {change.evidence.map((e, i) => (
                <li key={i} className="min-w-0 text-xs text-fg-muted">
                  <span className="text-fg-secondary">{labels[e.kind] ?? e.kind.replace(/_/g, " ")}</span>
                  {e.pr ? ` · PR #${e.pr}` : ""} · {when(e.at)}
                  {e.detail && <span className="block text-fg-muted">{e.detail}</span>}
                </li>
              ))}
            </ul>
          </Disclosure>
        </div>
      )}
    </li>
  );
}


function BanditCard({ b, canManage, busy, minSamples, onPin }: { b: LearningBandit; canManage: boolean; busy: boolean; minSamples: number; onPin: (agent: string, arm: string | null) => void }) {
  const refusal = canManage ? undefined : "Only an admin or the owner can pin a variant";
  return (
    <div className={cardClass} data-testid={`bandit-${b.agent}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-fg">{agentLabel(b.agent)}</h3>
          <p className="text-xs text-fg-muted">
            {b.pinned
              ? `Pinned to ${b.arms.find((a) => a.key === b.pinned)?.label ?? b.pinned}: no trying others.`
              : `Tries other variants on at most ${pct(b.exploration_cap)} of its work; a variant needs ${plural(minSamples, "outcome")} before it can win.`}
          </p>
        </div>
        {b.pinned && (
          <button type="button" className={smallSecondaryButton} disabled={!canManage || busy} title={refusal} onClick={() => onPin(b.agent, null)}>
            Unpin
          </button>
        )}
      </div>
      <Table
        label={`${agentLabel(b.agent)} variants`}
        head={["Variant", "Uses", "Average", "Best case", "Status", ""]}
        empty="No variants."
        rows={b.arms.map((a) => {
          const status = b.pinned === a.key ? "Pinned" : a.key === b.default_arm ? "Default" : a.eligible ? "Competing" : "Gathering outcomes";
          return [
            <span key="l" className="font-medium">{a.label}</span>,
            count(a.pulls),
            a.pulls ? signed(a.mean) : "—",
            a.pulls ? signed(a.ucb) : "—",
            <StatusPill key="s" tone={status === "Pinned" ? "success" : "neutral"}>{status}</StatusPill>,
            b.pinned === a.key ? null : (
              <button key="p" type="button" className={smallSecondaryButton} disabled={!canManage || busy} title={refusal} onClick={() => onPin(b.agent, a.key)} aria-label={`Pin ${a.label} for ${agentLabel(b.agent)}`}>
                Pin
              </button>
            ),
          ];
        })}
      />
    </div>
  );
}

function Weights({
  data,
  canManage,
  onSaved,
}: {
  data: Learning;
  canManage: boolean;
  onSaved: (w: Record<string, number>) => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const changed = Object.entries(draft).filter(([k, v]) => Number(v) !== data.weights[k]);
  const save = async (weights: Record<string, number>) => {
    setSaving(true);
    setProblem("");
    try {
      const res = await api.putRewardWeights(weights);
      setDraft({});
      onSaved(res.weights);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setSaving(false);
    }
  };
  const invalid = changed.some(([, v]) => v.trim() === "" || Number.isNaN(Number(v)) || Number(v) < -3 || Number(v) > 3);
  return (
    <Section title="Scoring" id="weights">
      <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-prose text-sm text-fg-muted">
          What counts as good or bad: each signal&apos;s weight, between −3 and 3. Reverts, dismissed comments and fixes that broke CI count against; the number of comments never counts for anything.
        </p>
        {canManage && (
          <button type="button" className={smallSecondaryButton} disabled={saving} onClick={() => void save({})}>
            Back to defaults
          </button>
        )}
      </div>
      <Table
        label="Signal weights"
        head={["Signal", "Seen", "Weight", "Default"]}
        empty="No signals."
        rows={data.signals.map((s) => [
          <span key="l">{s.label}</span>,
          count(s.count),
          canManage ? (
            <div key="w" className="ml-auto w-24">
            <input
              type="number"
              step="0.1"
              min={-3}
              max={3}
              aria-label={`Weight for ${s.label}`}
              value={draft[s.kind] ?? String(data.weights[s.kind] ?? s.weight)}
              onChange={(e) => setDraft((d) => ({ ...d, [s.kind]: e.target.value }))}
              className={`${inputClass} text-right tabular-nums`}
            />
            </div>
          ) : (
            signed(data.weights[s.kind] ?? s.weight)
          ),
          signed(data.default_weights[s.kind] ?? s.weight),
        ])}
      />
      {canManage && (
        <SaveBar
          // An invalid weight leaves nothing savable (Save off) but Discard stays on.
          count={invalid ? 0 : changed.length}
          idleText={invalid ? "Fix the weight to save" : undefined}
          saving={saving}
          problem={problem || (invalid ? "Each weight must be a number between −3 and 3." : undefined)}
          onDiscard={() => {
            setDraft({});
            setProblem("");
          }}
          onSave={() => void save({ ...data.weights, ...Object.fromEntries(changed.map(([k, v]) => [k, Number(v)])) })}
          testId="weights-save-bar"
        />
      )}
        </div>
    </Section>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function LearningPage() {
  return (
    <Suspense fallback={null}>
      <LearningView />
    </Suspense>
  );
}

function LearningView() {
  const params = useSearchParams();
  const view = params.get("view") === "details" ? "details" : params.get("view") === "where" ? "where" : "overview";
  // Local runs: the cloud coder against people's own machines, when the server has it.
  const [where, setWhere] = useState<LocalLearning | null>(null);
  useEffect(() => {
    localApi.learning().then(setWhere).catch(() => setWhere(null));
  }, []);
  // The hash is read after the first render (it is not part of the server's URL).
  const [hash, setHash] = useState("");
  useEffect(() => {
    const read = () => setHash(window.location.hash);
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const section = sectionOf(params.get("section"), hash);
  // The range lives in the URL (`days=`), so a view can be shared.
  const router = useRouter();
  const fromUrl = params.get("days");
  const days: Days = DAYS.find((d) => d.value === fromUrl)?.value ?? "30";
  const setDays = (d: Days) => {
    const next = new URLSearchParams(params.toString());
    if (d === "30") next.delete("days");
    else next.set("days", d);
    const q = next.toString();
    router.replace(`/learning${q ? `?${q}` : ""}`, { scroll: false });
  };
  const [repo, setRepo] = useState("");
  const [repoNames, setRepoNames] = useState<string[]>([]);
  const [data, setData] = useKept<Learning | null>(`learning:${days}:${repo}`, null, { carry: true });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!data);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const { confirm } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getLearning(Number(days), repo || undefined);
      setData(res);
      if (!repo) setRepoNames(res.repos.map((r) => r.repo));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setLoading(false);
    }
  }, [days, repo]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Runs one admin action, then reloads; a refusal is said in words above the controls. */
  const act = async (what: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await what();
      setNotice(done);
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "The request failed.";
      setActionError(errorStatus(e) === 403 ? "Your role does not allow this. Only an admin or the owner can change what CoderHelm learned (error 403)." : msg);
    } finally {
      setBusy(false);
    }
  };

  // Pin, turn off, turn on and weights need the "learning" capability. The
  // API's `can_manage` stands in only until `/api/me` has answered with
  // capabilities (an older gateway), so nothing shows that the server refuses.
  const access = useCan();
  const canManage = access.me?.capabilities ? access.can("learning") : access.ready ? !!data?.can_manage && access.can("learning") : false;
  const labels = useMemo(() => Object.fromEntries((data?.signals ?? []).map((s) => [s.kind, s.label])), [data?.signals]);
  const active = data?.changes.filter((c) => !c.reverted && (!repo || c.repo === repo)).length ?? 0;

  const revertRepo = async () => {
    if (!repo) return;
    const ok = await confirm({
      title: `Turn off every change for ${repo}?`,
      message: `CoderHelm goes back to its default behavior on ${repo}: ${plural(active, "change")} stop applying. The outcomes are kept, and you can turn each change back on.`,
      confirmLabel: "Turn off all",
      destructive: true,
    });
    if (ok === "primary") await act(() => api.revertRepo(repo), `Turned off every change for ${repo}.`);
  };

  const changesSection = (data: Learning) => (
          <Section
            title="What changed and why"
            id="changes"
            description="Every change in behavior that came from outcomes. Turning one off puts that repository back on the default; the outcomes are kept."
            actions={
              repo ? (
                <button type="button" className={buttonClass("secondary", "sm")} disabled={!canManage || busy || active === 0} title={canManage ? undefined : "Only an admin or the owner can turn changes off"} onClick={() => void revertRepo()}>
                  Turn off all for this repository
                </button>
              ) : undefined
            }
          >
            {!repo && data.changes.length > 0 && <p className="mb-3 text-sm text-fg-muted">To undo every change for one repository at once, pick it in the repository filter at the top.</p>}
            {data.changes.length === 0 ? (
              <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">
                No changes yet. Nothing changes until a repository has {plural(data.min_samples, "outcome")} pointing the same way.
              </p>
            ) : (
              <ul className="space-y-3">
                {data.changes.map((c) => (
                  <ChangeItem
                    key={c.id}
                    change={c}
                    labels={labels}
                    canManage={canManage}
                    busy={busy}
                    onRevert={async (x) => {
                      const ok = await confirm({
                        title: "Undo this change?",
                        message: `CoderHelm goes back to its default for ${keyWords(x.key).toLowerCase()} on ${x.repo || "all repositories"}. The outcomes are kept, and you can turn it back on.`,
                        confirmLabel: "Undo change",
                        destructive: true,
                      });
                      if (ok === "primary") await act(() => api.revertChange(x.id), `Turned off: ${keyWords(x.key)} on ${x.repo || "all repositories"}.`);
                    }}
                    onRestore={(x) => void act(() => api.restoreChange(x.id), `Turned back on: ${x.key} on ${x.repo || "all repositories"}.`)}
                  />
                ))}
              </ul>
            )}
          </Section>
  );

  const variantsSection = (data: Learning) => (
          <Section
            title="Variants"
            id="variants"
            description="Where an agent has more than one way to work, it mostly uses the one with the best outcomes and sometimes tries the others. Pin one to stop the trying."
          >
            {data.bandit.length === 0 ? (
              <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">No agent has variants to choose between.</p>
            ) : (
              <div className="space-y-4">
                {data.bandit.map((b) => (
                  <BanditCard
                    key={b.agent}
                    b={b}
                    canManage={canManage}
                    busy={busy}
                    minSamples={data.min_samples}
                    onPin={(agent, arm) =>
                      void act(
                        () => api.pinVariant(agent, arm),
                        arm ? `Pinned ${b.arms.find((a) => a.key === arm)?.label ?? arm} for ${agentLabel(agent)}.` : `${agentLabel(agent)} chooses by results again.`,
                      )
                    }
                  />
                ))}
              </div>
            )}
          </Section>
  );

  const filters = (
    <div className="flex flex-wrap items-center gap-3">
      <Segmented label="Period" options={[...DAYS]} value={days} onChange={setDays} />
      <RepoFilter value={repo} onChange={setRepo} repos={repoNames} />
    </div>
  );

  return (
    <Page>
      <PageHeader
        title="Learning"
        lead="Whether CoderHelm is getting better at your team's work, what it learned from your team, what it is trying now and what it costs. It learns only from what people and CI did with its work, never from what it says about itself."
      />

      <Tabs
        label="Learning views"
        className="mt-2"
        items={[
          { value: "overview", label: "Overview", href: "/learning" },
          ...(where ? [{ value: "where", label: "Where it ran", href: "/learning?view=where" }] : []),
          { value: "details", label: "Details and settings", href: "/learning?view=details" },
        ]}
        value={view}
      />

      {view === "where" ? (
        where ? <WhereItRan data={where} /> : <div className="mt-6"><ChartSkeleton /></div>
      ) : view === "overview" ? (
        error ? (
          <div className="mt-6">
            <Problem title="Couldn't load what CoderHelm learned" onRetry={() => void load()} details={error}>
              Nothing has changed. Check your connection and try again.
            </Problem>
          </div>
        ) : loading && !data ? (
          <div className="mt-6 space-y-4" aria-busy="true">
            <CardSkeleton />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
            <ChartSkeleton />
          </div>
        ) : data ? (
          <div className="mt-6" aria-busy={loading}>
            <LearningOverview data={data} controls={filters} />
          </div>
        ) : null
      ) : (
        <>
          <Tabs
            label="Details and settings"
            className="mt-4"
            // Five tabs don't fit a phone: there they are one select, never a sideways row.
            selectAbove={4}
            items={SECTIONS.map((x) => ({ value: x.value, label: x.label, href: `/learning?view=details&section=${x.value}` }))}
            value={section}
          />
          <p className="mt-3 max-w-prose text-sm text-fg-muted" data-testid="section-says">
            {SECTIONS.find((x) => x.value === section)?.says}
          </p>

          <div className="mt-4 space-y-3">
            {!canManage && (
              <Callout variant="neutral" title="You can see everything here" live={false}>
                <p>Only an admin or the owner can pin a variant, turn a change off or on, or change how outcomes are scored. Ask one of them if something here looks wrong.</p>
              </Callout>
            )}
            {actionError && (
              <Callout variant="error" title="That was not changed">
                <p>{actionError}</p>
              </Callout>
            )}
            {notice && !actionError && <Callout variant="success">{notice}</Callout>}
          </div>

          {(section === "changes" || section === "lessons" || section === "health") && <div className="mt-6">{filters}</div>}

          {section === "health" && (
            <>
              <LearningHealthSection />
              <ScorecardSection repo={repo} />
            </>
          )}
          {section === "strategies" && <StrategyBoardSection />}

          {section !== "health" &&
            (error ? (
              <div className="mt-6">
                <Problem title="Couldn't load what CoderHelm learned" onRetry={() => void load()} details={error}>
                  Nothing has changed. Check your connection and try again.
                </Problem>
              </div>
            ) : loading && !data ? (
              <div className="mt-6 space-y-4" aria-busy="true">
                <ChartSkeleton />
                <ListSkeleton rows={4} label="Loading what CoderHelm learned" />
              </div>
            ) : data ? (
              <div aria-busy={loading || busy}>
                {section === "changes" && (
                  <>
                    {data.totals.events === 0 ? (
                      <div className="mt-6">
                        <Callout variant="neutral" title="Nothing learned yet">
                          <p>
                            CoderHelm learns from what happens to its reviews and pull requests. It needs {plural(data.min_samples, "outcome")} in a repository before anything changes how it works. Try a longer period, or another repository.
                          </p>
                        </Callout>
                      </div>
                    ) : (
                      <Categories data={data} />
                    )}
                    {changesSection(data)}
                  </>
                )}
                {section === "lessons" && (
                  <>
                    <OutcomeLessonsSection repo={repo} canManage={canManage} />
                    <ReviewerAsksSection canManage={canManage} />
                    <Examples list={data.exemplars} loading={loading && (data.repo ?? "") !== repo} />
                  </>
                )}
                {section === "strategies" && variantsSection(data)}
                {section === "scoring" && (
                  <Weights key={JSON.stringify(data.weights)} data={data} canManage={canManage} onSaved={(w) => setData((d) => (d ? { ...d, weights: w } : d))} />
                )}
              </div>
            ) : null)}
      </>
      )}
    </Page>
  );
}
