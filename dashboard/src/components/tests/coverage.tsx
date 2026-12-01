"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { api, type CoverageArea, type TestCoverage, type TestReason, type TestRecommendation } from "@/lib/api";
import { EVIDENCE_LABEL, REASON_LABEL, RECOMMENDATION_STATUS, plural, testHref } from "@/lib/tests";
import { errorMessage } from "@/lib/data-sources";
import { StatusPill } from "@/components/status-pill";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Menu } from "@/components/menu";
import { Code } from "@/components/settings/code";
import { MoreIcon } from "@/components/icons";
import { focusRing, linkButton, smallPrimaryButton, smallSecondaryButton } from "@/components/ui";
import { EmptyBox, LoadError, Loading, SectionHeading, Select, StatCard } from "./common";
import { useLoad } from "./use-load";

/** Suggestions shown before "Show N more". */
const TOP = 10;

type ReasonFilter = TestReason | "all";

/**
 * Tests worth adding: a summary first (pages and journeys with a test, and
 * how many are worth one), then one ranked row per page or journey with
 * why it matters and the pull requests behind it. "Write this test" is the
 * one action; Dismiss sits in each row's menu and in the bulk bar.
 */
export function CoverageView({ repo, canEdit }: { repo: string; canEdit: boolean }) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { data, setData, error, loading, reload } = useLoad(() => api.getTestCoverage(repo), `coverage:${repo}`);
  const [busy, setBusy] = useState("");
  const [reason, setReason] = useState<ReasonFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const setStatus = (ids: string[], status: TestRecommendation["status"]) =>
    setData((prev) =>
      prev ? { ...prev, recommendations: prev.recommendations.map((r) => (ids.includes(r.id) ? { ...r, status } : r)) } : prev,
    );

  const accept = async (r: TestRecommendation) => {
    const ok = await confirm({
      title: `Write a test for the ${r.title.charAt(0).toLowerCase()}${r.title.slice(1)}?`,
      message:
        "CoderHelm writes the test and opens a pull request for your team to review. It only opens the PR once the test builds and passes 10 runs in a row, and for a bug, fails on the code before the fix.",
      confirmLabel: "Write the test",
    });
    if (ok !== "primary") return;
    setBusy(r.id);
    try {
      await api.acceptTestRecommendation(r.id);
      setStatus([r.id], "generating");
      toast("CoderHelm is writing the test");
    } catch (e) {
      toast(errorMessage(e, "Couldn't start it."), "error");
    } finally {
      setBusy("");
    }
  };

  const dismiss = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBusy(ids.length === 1 ? ids[0] : "bulk");
    try {
      if (ids.length === 1) await api.dismissTestRecommendation(ids[0]);
      else await api.dismissTestRecommendations(ids);
      setStatus(ids, "dismissed");
      setPicked(new Set());
      toast(ids.length === 1 ? "Dismissed. It comes back only if new evidence arrives." : `Dismissed ${ids.length}. They come back only if new evidence arrives.`);
    } catch (e) {
      toast(errorMessage(e, "Couldn't dismiss it."), "error");
    } finally {
      setBusy("");
    }
  };

  const all = useMemo(() => (data?.recommendations ?? []).filter((r) => r.status !== "dismissed"), [data]);
  const reasonsHere = useMemo(() => {
    const seen = new Set<TestReason>();
    for (const r of all) for (const x of r.reasons ?? (r.reason ? [r.reason] : [])) seen.add(x);
    return (Object.keys(REASON_LABEL) as TestReason[]).filter((x) => seen.has(x));
  }, [all]);

  if (error) return <LoadError what="coverage" message={error} onRetry={reload} />;
  if (loading && !data) return <Loading what="coverage" />;

  const shownList = reason === "all" ? all : all.filter((r) => (r.reasons ?? [r.reason]).includes(reason));
  const visible = showAll ? shownList : shownList.slice(0, TOP);
  const hidden = shownList.length - visible.length;
  const repos = new Set(all.map((r) => r.repo));
  const openIds = visible.filter((r) => r.status === "open").map((r) => r.id);
  const allPicked = openIds.length > 0 && openIds.every((id) => picked.has(id));
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-8">
      <CoverageSummary data={data} open={all.filter((r) => r.status === "open")} />

      <section aria-labelledby="recs-heading">
        <SectionHeading
          id="recs-heading"
          aside={
            reasonsHere.length > 1 ? (
              <div className="w-full sm:w-56">
                <Select<ReasonFilter>
                  label="Why"
                  hideLabel
                  value={reason}
                  onChange={(v) => {
                    setReason(v);
                    setShowAll(false);
                  }}
                  options={[{ value: "all", label: "Every reason" }, ...reasonsHere.map((x) => ({ value: x, label: REASON_LABEL[x] }))]}
                />
              </div>
            ) : undefined
          }
        >
          Tests worth adding
        </SectionHeading>
        <p className="mb-3 max-w-prose text-sm text-zinc-400">
          Pages and journeys with no E2E test, riskiest first: errors in production, payments and sign-in, busy pages, frequent changes and bugs fixed without a test.
        </p>
        {data?.rebuilding && (
          <p role="status" className="mb-3 max-w-prose rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3 text-sm text-zinc-300">
            Suggestions are being rebuilt by page and journey. This page fills in after the next read of your repositories.
          </p>
        )}
        {canEdit && openIds.length > 0 && (
          <div role="toolbar" aria-label="Bulk actions" className="mb-2 flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-zinc-400">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={allPicked}
                onChange={() => setPicked(allPicked ? new Set() : new Set(openIds))}
                className={`h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-zinc-100 ${focusRing}`}
              />
              {picked.size > 0 ? `${picked.size} selected` : "Select all shown"}
            </label>
            {picked.size > 0 && (
              <>
                <button type="button" onClick={() => dismiss([...picked])} disabled={busy === "bulk"} className={smallSecondaryButton}>
                  Dismiss {picked.size}
                </button>
                <button type="button" onClick={() => setPicked(new Set())} className={linkButton}>
                  Clear
                </button>
              </>
            )}
          </div>
        )}
        {shownList.length === 0 ? (
          <EmptyBox>{all.length === 0 ? "No suggestions right now. Every page with a reason to have a test has one." : "No suggestions for this reason."}</EmptyBox>
        ) : (
          <>
            <ul aria-label="Suggested tests" className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/50">
              {visible.map((r, i) => (
                <SuggestionRow
                  key={r.id}
                  r={r}
                  rank={i + 1}
                  showRepo={repos.size > 1}
                  canEdit={canEdit}
                  busy={busy === r.id}
                  picked={picked.has(r.id)}
                  onPick={() => toggle(r.id)}
                  onAccept={() => accept(r)}
                  onDismiss={() => dismiss([r.id])}
                />
              ))}
            </ul>
            {hidden > 0 && (
              <p className="mt-3">
                <button type="button" onClick={() => setShowAll(true)} className={linkButton}>
                  Show {hidden} more
                </button>
              </p>
            )}
          </>
        )}
        {(data?.dismissed ?? 0) > 0 && (
          <p className="mt-3 text-xs text-zinc-400">{plural(data?.dismissed ?? 0, "suggestion")} dismissed. A dismissed one comes back when a new pull request or error arrives for it.</p>
        )}
      </section>

      <AreasSection areas={data?.areas ?? []} />
    </div>
  );
}

/** The headline: pages and journeys with a test, and the top gaps. */
function CoverageSummary({ data, open }: { data: TestCoverage | null; open: TestRecommendation[] }) {
  const s = data?.summary;
  const top = open.slice(0, 3).map((r) => r.title);
  return (
    <section aria-labelledby="coverage-heading" data-testid="coverage-summary">
      <SectionHeading id="coverage-heading">Coverage</SectionHeading>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {s && s.pages > 0 && (
          <StatCard
            label="Pages with an E2E test"
            value={`${s.pages_covered} of ${s.pages}`}
            hint={`${Math.round((s.pages_covered / s.pages) * 100)}% of the pages your routes serve`}
            tone={s.pages_covered === s.pages ? "success" : undefined}
          />
        )}
        {s && s.journeys > 0 && (
          <StatCard label="Journeys with an E2E test" value={`${s.journeys_covered} of ${s.journeys}`} hint="Sign-in, checkout and your test map's areas" />
        )}
        <StatCard
          label="Tests worth adding"
          value={open.length}
          hint={open.length === 0 ? "Nothing urgent" : `${plural(open.filter((r) => r.reason === "errors" || r.reason === "risky").length, "is", "are")} on a risky page`}
          tone={open.length > 0 ? "warning" : "success"}
        />
      </dl>
      {top.length > 0 && (
        <p className="mt-3 text-sm text-zinc-300" data-testid="top-gaps">
          <span className="text-zinc-400">Top gaps:</span> {top.join(", ")}
        </p>
      )}
    </section>
  );
}

function SuggestionRow({
  r,
  rank,
  showRepo,
  canEdit,
  busy,
  picked,
  onPick,
  onAccept,
  onDismiss,
}: {
  r: TestRecommendation;
  rank: number;
  showRepo: boolean;
  canEdit: boolean;
  busy: boolean;
  picked: boolean;
  onPick: () => void;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(false);
  const prs = r.prs ?? [];
  const incidents = r.evidence.filter((e) => e.kind === "error" || e.kind === "alert");
  // Evidence from a server that sends no pull request list.
  const other = prs.length === 0 ? r.evidence.filter((e) => e.kind !== "error" && e.kind !== "alert" && e.kind !== "traffic") : [];
  const pickable = canEdit && r.status === "open";
  return (
    <li className="flex gap-3 px-4 py-3.5 sm:px-5" data-testid="suggestion">
      {canEdit && (
        <span className="pt-0.5">
          <input
            type="checkbox"
            aria-label={`Select ${r.title}`}
            checked={picked}
            disabled={!pickable}
            onChange={onPick}
            className={`h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-zinc-100 disabled:opacity-30 ${focusRing}`}
          />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-sm font-medium text-zinc-100">
              <span className="sr-only">{rank}. </span>
              {r.title}
              {r.kind === "journey" && <span className="ml-2 rounded border border-zinc-700 px-1.5 py-px align-middle text-xs font-normal text-zinc-400">Journey</span>}
              {r.reopened && <span className="ml-2 rounded border border-amber-500/40 px-1.5 py-px align-middle text-xs font-normal text-amber-300">New evidence</span>}
            </p>
            <p className="mt-0.5 text-sm text-zinc-400">{r.why}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {r.status !== "open" && <StatusPill tone={r.status === "pr_opened" ? "success" : "neutral"}>{RECOMMENDATION_STATUS[r.status]}</StatusPill>}
            {r.pr_url && (
              <a href={r.pr_url} target="_blank" rel="noreferrer" className={linkButton}>
                Open the PR
              </a>
            )}
            {canEdit && r.status === "open" && (
              <>
                <button type="button" onClick={onAccept} disabled={busy} className={smallPrimaryButton}>
                  Write this test
                </button>
                <Menu
                  label={`Actions for ${r.title}`}
                  width="w-48"
                  items={[{ label: "Dismiss", note: "Back only on new evidence", onSelect: onDismiss, disabled: busy }]}
                  trigger={
                    <button
                      type="button"
                      aria-label={`More actions for ${r.title}`}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 ${focusRing}`}
                    >
                      <MoreIcon />
                    </button>
                  }
                />
              </>
            )}
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
          {r.reason && <span className="text-zinc-300">{REASON_LABEL[r.reason]}</span>}
          {showRepo && <Code>{r.repo}</Code>}
          {r.route && <Code>{r.route}</Code>}
          {incidents.map((e, i) =>
            e.url ? (
              <Link key={i} href={e.url} className="text-red-200 underline underline-offset-2 hover:text-red-100">
                {EVIDENCE_LABEL[e.kind]}: {e.text}
              </Link>
            ) : (
              <span key={i} className="text-red-200">
                {EVIDENCE_LABEL[e.kind]}: {e.text}
              </span>
            ),
          )}
          {prs.length > 0 && (
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={`${linkButton} min-h-0 text-xs`}>
              {plural(prs.length, "pull request")}
              {prs.some((p) => p.fix) ? `, ${plural(prs.filter((p) => p.fix).length, "bug fix", "bug fixes")}` : ""}
            </button>
          )}
        </div>
        {open && prs.length > 0 && (
          <ul aria-label={`Pull requests for ${r.title}`} className="mt-2 space-y-1 text-xs">
            {prs.map((p) => (
              <li key={p.number} className="min-w-0 [overflow-wrap:anywhere]">
                <a href={p.url} target="_blank" rel="noreferrer" className="text-zinc-300 underline underline-offset-2 hover:text-zinc-100">
                  #{p.number} {p.title}
                </a>
                {p.fix && <span className="ml-2 text-amber-300">bug fix, no test</span>}
              </li>
            ))}
          </ul>
        )}
        {other.length > 0 && (
          <ul aria-label="Evidence" className="mt-2 space-y-1 text-xs text-zinc-400">
            {other.map((ev, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
                <span className="text-zinc-400">{EVIDENCE_LABEL[ev.kind] ?? "Evidence"}:</span>{" "}
                {ev.url ? (
                  <a href={ev.url} target="_blank" rel="noreferrer" className="text-zinc-300 underline underline-offset-2 hover:text-zinc-100">{ev.text}</a>
                ) : (
                  ev.text
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

function AreasSection({ areas }: { areas: CoverageArea[] }) {
  const [showCovered, setShowCovered] = useState(false);
  if (areas.length === 0) return null;
  const gaps = areas.filter((a) => !a.covered);
  const covered = areas.filter((a) => a.covered);
  return (
    <section aria-labelledby="areas-heading">
      <SectionHeading id="areas-heading">Test map areas</SectionHeading>
      <p className="mb-3 max-w-prose text-sm text-zinc-400">
        {covered.length} of {plural(areas.length, "area")} in your test map {areas.length === 1 ? "has" : "have"} a test that ran in the last 30 days. Pages outside the test map are counted in Coverage above.
      </p>
      <ul aria-label="Areas without a test" className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/50">
        {gaps.map((a) => <AreaRow key={a.area} area={a} />)}
        {showCovered && covered.map((a) => <AreaRow key={a.area} area={a} />)}
      </ul>
      {covered.length > 0 && (
        <p className="mt-3">
          <button type="button" onClick={() => setShowCovered((v) => !v)} className={linkButton} aria-expanded={showCovered}>
            {showCovered ? "Hide covered areas" : `Show ${plural(covered.length, "covered area")}`}
          </button>
        </p>
      )}
    </section>
  );
}

function AreaRow({ area }: { area: CoverageArea }) {
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-medium text-zinc-100">{area.area}</p>
        {area.covered ? <StatusPill tone="success">{plural(area.tests.length, "test")}</StatusPill> : <StatusPill tone="warning">No test</StatusPill>}
      </div>
      {area.paths.length > 0 && (
        <p className="mt-1 wrap-anywhere font-mono text-xs text-zinc-400">{area.paths.slice(0, 4).join("  ")}{area.paths.length > 4 ? `  +${area.paths.length - 4} more` : ""}</p>
      )}
      {area.tests.length > 0 && (
        <ul aria-label={`Tests for ${area.area}`} className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {area.tests.slice(0, 6).map((t) => (
            <li key={t.id} className="min-w-0 max-w-full">
              <Link href={testHref(t.id)} className={`${linkButton} text-left`}>{t.title}</Link>
            </li>
          ))}
        </ul>
      )}
      {area.covered && <p className="mt-1 text-xs text-zinc-400">{plural(area.runs_30d, "run")} in the last 30 days</p>}
    </li>
  );
}
