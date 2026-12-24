"use client";

// Approval by risk, a page of Code review: each pull request's risk, what the
// policy would have approved beside what people did, and what CoderHelm does
// with it on each repository.

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { api, errorStatus, type PrRisks, type RiskMode, type RiskRating } from "@/lib/api";
import { useCan } from "@/hooks/use-can";
import { RoleGuard } from "@/components/role-guard";
import { useConfirm } from "@/components/confirm-dialog";
import { Page, PageHeader } from "@/components/page";
import { Select } from "@/components/select";
import { Code } from "@/components/settings";
import { Tabs } from "@/components/tabs";
import { useToast } from "@/components/toast";
import { Chip, List, ListEmpty, ListError, ListRow, ListSkeleton, ListToolbar, timeAgo, useListParams, useTeamRepos } from "@/components/list";
import { MODE_HELP, MODE_LABEL, peopleDid, policyDid, RISK_LOOK, RISK_TONE, RiskReasons } from "@/components/risk/words";

const LEAD = "How risky each pull request is, and what your policy would approve without a person. Nothing written in a pull request changes its rating.";

export default function RiskPageGuarded() {
  return (
    <RoleGuard need="view">
      <Suspense
        fallback={
          <Page>
            <PageHeader title="Approval by risk" lead={LEAD} />
            <div className="mt-6">
              <ListSkeleton />
            </div>
          </Page>
        }
      >
        <RiskPage />
      </Suspense>
    </RoleGuard>
  );
}

const shortRepo = (r: string) => r.split("/").pop() || r;

const SHOWS: Record<string, (r: RiskRating) => boolean> = {
  "": () => true,
  approve: (r) => r.would_approve,
  disagreed: (r) => r.beside === "people_disagreed",
};

/** What the policy would have done beside what people did, in a sentence or two. */
function countsLine(d: PrRisks): string {
  const { rated, would_approve: would, same, people_disagreed: against, open } = d.counts;
  if (!rated) return "";
  const lead = `Your policy allows ${would} of the ${rated} pull request${rated === 1 ? "" : "s"} rated in the last ${d.days} days.`;
  if (!would) return lead;
  const parts = [`people agreed on ${same}`, `disagreed on ${against}`];
  if (open) parts.push(`${open} still open`);
  return `${lead} Of those, ${parts.join(", ")}.`;
}

function RiskPage() {
  const [params, setParams] = useListParams({ view: "", repo: "", q: "", show: "" });
  const [data, setData] = useState<PrRisks | null>(null);
  const [failed, setFailed] = useState<"" | "old" | string>("");
  const teamRepos = useTeamRepos();
  const { ready } = useCan();
  const { repo } = params;
  const settings = params.view === "settings";

  const load = useCallback(() => {
    setFailed("");
    api.getPrRisks(repo || undefined).then(setData, (e) => setFailed(errorStatus(e) === 404 ? "old" : e instanceof Error ? e.message : "Could not load"));
  }, [repo]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const rows = data?.pull_requests ?? [];
  const show = params.show in SHOWS ? params.show : "";
  const q = params.q.trim().toLowerCase().replace(/^#/, "");
  const shown = rows.filter(SHOWS[show]).filter((r) => !q || [r.title, r.author, r.repo, String(r.number)].some((v) => v.toLowerCase().includes(q)));
  const filtered = !!q || !!show || !!repo;
  const clear = () => setParams({ q: "", show: "", repo: "" });

  const tab = (view: string) => {
    const sp = new URLSearchParams();
    if (view) sp.set("view", view);
    if (repo && !view) sp.set("repo", repo);
    return `/reviewer/risk${sp.size ? `?${sp}` : ""}`;
  };

  return (
    <Page>
      <PageHeader title="Approval by risk" lead={LEAD} />
      <Tabs
        label="Approval by risk views"
        value={settings ? "settings" : "prs"}
        items={[
          { value: "prs", label: "Pull requests", href: tab("") },
          { value: "settings", label: "Settings", href: tab("settings") },
        ]}
      />
      <div className="mt-6 min-w-0">
        {failed === "old" ? (
          <p className="text-sm text-fg-muted">This install doesn&apos;t have this yet. It comes with its next update.</p>
        ) : failed ? (
          <ListError title="Couldn't load the ratings" onRetry={load} details={failed} />
        ) : !data || !ready ? (
          <ListSkeleton rows={4} label="Loading ratings" />
        ) : settings ? (
          <RepoModes data={data} repos={teamRepos} onSaved={(r, mode) => setData({ ...data, modes: { ...data.modes, [r.toLowerCase()]: mode } })} />
        ) : (
          <>
            {data.counts.rated > 0 && (
              <p className="mb-4 max-w-prose text-sm text-fg-secondary" data-testid="risk-counts">
                {countsLine(data)}
              </p>
            )}
            <ListToolbar
              className="mb-4"
              search={{ value: params.q, onChange: (v) => setParams({ q: v }, { replace: true }), placeholder: "Search pull requests…", label: "Search rated pull requests" }}
              status={{
                value: show,
                onChange: (v) => setParams({ show: v }),
                label: "Show pull requests",
                options: [
                  { value: "", label: "All" },
                  { value: "approve", label: "Policy allows" },
                  { value: "disagreed", label: "People disagreed" },
                ],
              }}
              repo={{ value: repo, onChange: (v) => setParams({ repo: v }), repos: teamRepos }}
              onClear={filtered ? clear : undefined}
            />
            {shown.length ? (
              <List label="Rated pull requests">
                {shown.map((r) => (
                  <RatedRow key={`${r.repo}#${r.number}`} r={r} />
                ))}
              </List>
            ) : (
              <ListEmpty title={filtered ? "No pull requests match" : "Nothing rated yet"} onClear={filtered ? clear : undefined}>
                {filtered ? "Try another filter." : "A pull request is rated when it opens or gets a new commit, and again when its checks finish."}
              </ListEmpty>
            )}
          </>
        )}
      </div>
    </Page>
  );
}

function RatedRow({ r }: { r: RiskRating }) {
  return (
    <ListRow
      status={{ tone: RISK_TONE[r.risk] }}
      title={`#${r.number} ${r.title || "Pull request"}`}
      titleText={r.title}
      href={`/reviewer/pr?repo=${encodeURIComponent(r.repo)}&pr=${r.number}`}
      meta={[RISK_LOOK[r.risk].label, shortRepo(r.repo), r.author, timeAgo(r.rated_at)]}
      summary={peopleDid(r)}
      summaryTone={r.beside === "people_disagreed" ? "attention" : "muted"}
      chips={<Chip tone={r.would_approve ? "info" : "neutral"}>{policyDid(r)}</Chip>}
      detailsLabel="Reasons"
      detailsFor={`reasons for ${shortRepo(r.repo)} #${r.number}`}
      details={<RiskReasons rating={r} />}
      testId="risk-row"
      data={{ risk: r.risk, beside: r.beside }}
    />
  );
}

const MODES: RiskMode[] = ["off", "watch", "approve"];

function RepoModes({ data, repos, onSaved }: { data: PrRisks; repos: string[]; onSaved: (repo: string, mode: RiskMode) => void }) {
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const shown = useMemo(() => repos.filter((r) => r.toLowerCase().includes(q.trim().toLowerCase())), [repos, q]);

  const save = async (repo: string, mode: RiskMode) => {
    if (mode === "approve") {
      const ok = await confirm({
        title: `Let CoderHelm approve on ${shortRepo(repo)}?`,
        message:
          "It approves low risk pull requests your policy allows, once their checks pass. Your branch rules decide whether that is enough to merge, and with auto-merge on, some may merge without a person. A new commit takes the approval back.",
        confirmLabel: "Let it approve",
        cancelLabel: "Cancel",
      });
      if (ok !== "primary") return;
    }
    setBusy(repo);
    try {
      await api.setPrRiskMode(repo, mode);
      onSaved(repo, mode);
      toast("Saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save. Nothing changed.", "error");
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <p className="mb-4 max-w-prose text-sm text-fg-muted">
        What may be approved is set in <Code>{data.policy_path}</Code> on each repository&apos;s base branch. Without that file, low risk pull requests of up
        to 200 lines in 10 files. Files with code owners always wait for them.
        {data.may_change ? "" : " Only admins can change what CoderHelm does here."}
      </p>
      {repos.length > 8 && (
        <ListToolbar className="mb-4" search={{ value: q, onChange: setQ, placeholder: "Search repositories…" }} onClear={q ? () => setQ("") : undefined} />
      )}
      {shown.length ? (
        <List label="Repositories">
          {shown.map((repo) => {
            const mode = data.modes[repo.toLowerCase()] ?? data.default_mode;
            return (
              <ListRow
                key={repo}
                title={repo}
                meta={[MODE_HELP[mode]]}
                chips={
                  <Select
                    size="sm"
                    aria-label={`What CoderHelm does on ${repo}`}
                    value={mode}
                    disabled={!data.may_change || busy === repo}
                    options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
                    onChange={(m) => void save(repo, m)}
                    className="w-36"
                  />
                }
                testId="risk-repo"
                data={{ repo, mode }}
              />
            );
          })}
        </List>
      ) : (
        <ListEmpty title={q ? "No repositories match" : "No repositories yet"} onClear={q ? () => setQ("") : undefined}>
          Repositories CoderHelm can see show here.
        </ListEmpty>
      )}
    </>
  );
}
