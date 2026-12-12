"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorStatus, type StrategyAgent, type StrategyBoard, type StrategyRow } from "@/lib/api";
import { Callout } from "@/components/callout";
import { ListSkeleton } from "@/components/list";
import { StatusPill } from "@/components/status-pill";
import { cardClass, Section } from "@/components/page";
import { useConfirm } from "@/components/confirm-dialog";
import { smallSecondaryButton } from "@/components/ui";

// The strategy board: every agent that does work, each way it can do that
// work (a strategy), the budget factor it has earned (0.5x to 2x of its base
// budget, never past the team's limits), how much of its work was kept and
// the tokens a result used, how many results are settled and how many are
// still provisional, and why it moved. Admins retire, restore and pin a strategy, and lift a hold the
// independent check put on every factor. GET /api/learning/strategies.

const AGENT: Record<string, string> = {
  reviewer: "Reviewer",
  coder: "Coding agent",
  planner: "Planner",
  plan_chat: "Plan chat",
  feedback: "Follow-up work",
  alert_fix: "Alert and log fixes",
  security_fix: "Security fixes",
};
const agentName = (a: string) => AGENT[a] ?? a.replace(/_/g, " ");

/** A model id as people say it: claude-sonnet-5-5 is "Sonnet 5.5" (the same rule as the gateway's `models::model_name`). */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)((?:-\d{1,2})+)(?:-\d{8})?$/.exec(id);
  if (!m) return id;
  return `${m[1].charAt(0).toUpperCase()}${m[1].slice(1)} ${m[2].slice(1).split("-").join(".")}`;
}
const factorText = (f: number) => `${f.toFixed(2).replace(/0$/, "")}x`;
/** Tokens in short: 12,400 or 1.2M. */
export const tokensText = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 10_000 ? `${Math.round(n / 1000)}k` : Math.round(n).toLocaleString());
const keptText = (s: StrategyRow) => (s.kept_rate == null || !s.kept_of ? "no settled results yet" : `${Math.round(s.kept_rate * 100)}% of ${s.kept_of}`);

function stateOf(s: StrategyRow): { label: string; tone: "success" | "neutral" | "warning" | "error" } {
  if (s.retired) return { label: "Retired", tone: "error" };
  if (s.pinned) return { label: "Pinned", tone: "success" };
  if (s.under_sampled) return { label: "Trying", tone: "neutral" };
  if (s.factor > 1.05) return { label: "Earning more", tone: "success" };
  if (s.factor < 0.95) return { label: "Earning less", tone: "warning" };
  return { label: "Even", tone: "neutral" };
}

function Row({ agent, s, canManage, busy, onAct }: { agent: string; s: StrategyRow; canManage: boolean; busy: boolean; onAct: (a: "retire" | "restore", agent: string, s: StrategyRow) => void }) {
  const st = stateOf(s);
  return (
    <li className="min-w-0 border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0" data-testid={`strategy-${agent}-${s.key}`} data-state={st.label}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h4 className="min-w-0 flex-1 basis-40 text-sm font-medium text-fg [overflow-wrap:anywhere]">
          {s.label}
          {s.proposed && <span className="ml-2 text-xs font-normal text-fg-muted">proposed by CoderHelm</span>}
        </h4>
        <StatusPill tone={st.tone}>{st.label}</StatusPill>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <div>
          <dt className="text-xs text-fg-muted">Budget</dt>
          <dd className="tabular-nums text-fg" data-testid={`factor-${agent}-${s.key}`}>{factorText(s.factor)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-muted">Model</dt>
          <dd className="text-fg [overflow-wrap:anywhere]" data-testid={`model-${agent}-${s.key}`}>{s.model ? modelName(s.model) : "Your settings' model for the step"}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-muted">Kept</dt>
          <dd className="tabular-nums text-fg" data-testid={`kept-${agent}-${s.key}`}>{keptText(s)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-muted">Tokens per result</dt>
          <dd className="tabular-nums text-fg">{s.tokens_per_result == null ? "not known yet" : tokensText(s.tokens_per_result)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-muted">Results</dt>
          <dd className="tabular-nums text-fg">
            {Math.round(s.settled)} settled{s.provisional > 0 ? `, ${Math.round(s.provisional)} provisional` : ""}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-fg-muted">Tries</dt>
          <dd className="tabular-nums text-fg">{s.tries.toLocaleString()}</dd>
        </div>
      </dl>
      {s.why && <p className="mt-1 text-xs text-fg-muted [overflow-wrap:anywhere]">{s.why}</p>}
      {canManage && (
        <div className="mt-2 flex flex-wrap gap-2">
          {s.retired ? (
            <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => onAct("restore", agent, s)}>
              Restore
            </button>
          ) : (
            <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => onAct("retire", agent, s)}>
              Retire
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function AgentCard({ a, canManage, busy, onAct }: { a: StrategyAgent; canManage: boolean; busy: boolean; onAct: (x: "retire" | "restore", agent: string, s: StrategyRow) => void }) {
  return (
    <li className={cardClass} data-testid={`strategy-agent-${a.agent}`}>
      <h3 className="mb-3 text-sm font-medium text-fg">{agentName(a.agent)}</h3>
      <ul className="min-w-0">
        {a.strategies.map((s) => (
          <Row key={s.key} agent={a.agent} s={s} canManage={canManage} busy={busy} onAct={onAct} />
        ))}
      </ul>
    </li>
  );
}

export function StrategyBoardSection() {
  const [board, setBoard] = useState<StrategyBoard | null>(null);
  const [error, setError] = useState("");
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const { confirm } = useConfirm();

  const load = useCallback(async () => {
    setError("");
    try {
      setBoard(await api.getStrategies());
    } catch (e) {
      // A gateway from before the board has no such route: show nothing.
      if (errorStatus(e) === 404) setGone(true);
      else setError(e instanceof Error ? e.message : "The request failed.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (what: "retire" | "restore", agent: string, s: StrategyRow) => {
    const retire = what === "retire";
    const ok = await confirm({
      title: retire ? `Retire ${s.label}?` : `Bring back ${s.label}?`,
      message: retire
        ? `${agentName(agent)} stops using this strategy. Its results are kept and you can bring it back.`
        : `${agentName(agent)} may use this strategy again.`,
      confirmLabel: retire ? "Retire" : "Bring back",
      destructive: retire,
    });
    if (ok !== "primary") return;
    setBusy(true);
    try {
      if (retire) await api.retireStrategy(agent, s.key);
      else await api.restoreStrategy(agent, s.key);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  };

  const [judgeTokens, setJudgeTokens] = useState("");
  const [secondTokens, setSecondTokens] = useState("");
  const saveSecond = async (body: { enabled?: boolean; daily_tokens?: number }) => {
    setBusy(true);
    try {
      await api.setSecondReading(body);
      setSecondTokens("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  };
  const saveJudge = async (body: { enabled?: boolean; daily_tokens?: number }) => {
    setBusy(true);
    try {
      await api.setJudge(body);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  };
  const saveAttempts = async (off: boolean) => {
    setBusy(true);
    try {
      await api.setTwoAttempts(off);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  };

  const unfreeze = async () => {
    const ok = await confirm({
      title: "Lift the hold on budgets?",
      message: "Every agent goes back to earning more or less than its base budget, from its results. The independent check keeps running.",
      confirmLabel: "Lift the hold",
    });
    if (ok !== "primary") return;
    setBusy(true);
    try {
      await api.unfreezeBudgets();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  };

  if (gone) return null;
  const check = board?.check;
  const rescoring = board?.rescore && board.rescore.done === false;

  return (
    <Section
      title="Strategies and earned budget"
      id="strategies"
      description="Each way an agent can do its work competes on how much of its work your team keeps for the tokens it uses. A strategy that delivers earns up to twice its base budget, one that does not earns half, and one that is clearly worse than the best is retired. Only what people, CI, merges that stay, reverts and incidents did counts."
    >
      {error ? (
        <Callout
          variant="warning"
          title="Couldn't load the strategies"
          live={false}
          actions={
            <button type="button" className={smallSecondaryButton} onClick={() => void load()}>
              Try again
            </button>
          }
        >
          <p className="[overflow-wrap:anywhere]">{error}</p>
        </Callout>
      ) : !board ? (
        <ListSkeleton rows={3} label="Loading the strategies" />
      ) : (
        <div className="space-y-3" data-testid="strategy-board" data-frozen={board.frozen ? "yes" : "no"}>
          {board.frozen && (
            <Callout
              variant="error"
              title="Every budget is held at 1x"
              live={false}
              actions={
                board.can_manage ? (
                  <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => void unfreeze()}>
                    Lift the hold
                  </button>
                ) : undefined
              }
            >
              <p className="[overflow-wrap:anywhere]">{board.freeze.reason || "The independent check found credit and outcomes drifting apart."}</p>
            </Callout>
          )}
          {rescoring && (
            <Callout variant="info" title="Scoring the history again" live={false}>
              <p>
                {board.rescore?.changed?.toLocaleString() ?? 0} past results re-scored so far with the clean rules{board.rescore?.left ? `, ${board.rescore.left.toLocaleString()} to go` : ""}. Budgets stay at 1x until it finishes.
              </p>
            </Callout>
          )}
          {check && (
            <p className="text-sm text-fg-muted" data-testid="strategy-check">
              Independent check: a random {Math.round(check.sample_share * 100)}% of credited results is read again by a separate Claude model in a clean context. {check.checked.toLocaleString()} checked, {(check.disagreed + check.contradicted).toLocaleString()} disagreed with the credit
              {check.checked > 0 ? ` (${Math.round(check.rate * 100)}%, tolerance ${Math.round(check.tolerance * 100)}%)` : ""}.
            </p>
          )}
          {check?.judge && (
            <div className="min-w-0 text-sm text-fg-muted" data-testid="judge-setting" data-enabled={check.judge.enabled ? "yes" : "no"}>
              <p className="[overflow-wrap:anywhere]">
                {check.judge.line} Its budget is about {tokensText(check.judge.daily_tokens)} tokens a day; about {tokensText(check.judge.spent_today_tokens)} used today.
                {(check.outranked ?? 0) > 0 ? ` ${check.outranked} of its "no" answers were outranked by what CI and people did.` : ""}
              </p>
              {board.can_manage && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => void saveJudge({ enabled: !check.judge?.enabled })}>
                    {check.judge.enabled ? "Turn the judge off" : "Turn the judge on"}
                  </button>
                  <label className="flex items-center gap-2 text-xs">
                    Daily budget in tokens
                    <input
                      type="number"
                      min={0}
                      step="10000"
                      className="w-28 rounded border border-line bg-surface px-2 py-1 text-fg"
                      value={judgeTokens}
                      placeholder={String(check.judge.daily_tokens)}
                      onChange={(e) => setJudgeTokens(e.target.value)}
                    />
                  </label>
                  <button type="button" className={smallSecondaryButton} disabled={busy || judgeTokens === "" || !Number.isInteger(Number(judgeTokens)) || Number(judgeTokens) < 0} onClick={() => void saveJudge({ daily_tokens: Number(judgeTokens) })}>
                    Save budget
                  </button>
                </div>
              )}
            </div>
          )}
          {board.trying?.second_reading && (
            <div className="min-w-0 text-sm text-fg-muted" id="second-reading" data-testid="second-reading-setting" data-enabled={board.trying.second_reading.enabled ? "yes" : "no"}>
              <p className="[overflow-wrap:anywhere]">
                Second readings for the reviewer: {board.trying.second_reading.line} When on, CoderHelm takes a pull request whose review already has outcomes and reads the same diff twice, the standard way and one way or model it is trying, without posting anything. Both readings are scored against what your team did on the real review, so an experiment gets a verdict in days instead of weeks. It uses your own model tokens, counts in your daily limit, and stops at its own daily cap.
              </p>
              {board.can_manage && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => void saveSecond({ enabled: !board.trying?.second_reading?.enabled })} data-testid="second-reading-toggle">
                    {board.trying.second_reading.enabled ? "Turn second readings off" : "Turn second readings on"}
                  </button>
                  <label className="flex items-center gap-2 text-xs">
                    Daily cap in tokens
                    <input
                      type="number"
                      min={0}
                      step="10000"
                      className="w-28 rounded border border-line bg-surface px-2 py-1 text-fg"
                      value={secondTokens}
                      placeholder={String(board.trying.second_reading.daily_tokens)}
                      onChange={(e) => setSecondTokens(e.target.value)}
                    />
                  </label>
                  <button type="button" className={smallSecondaryButton} disabled={busy || secondTokens === "" || !Number.isInteger(Number(secondTokens)) || Number(secondTokens) < 0} onClick={() => void saveSecond({ daily_tokens: Number(secondTokens) })}>
                    Save cap
                  </button>
                </div>
              )}
            </div>
          )}
          {board.attempts && (
            <div className="min-w-0 text-sm text-fg-muted" data-testid="attempts-setting" data-off={board.attempts.off ? "yes" : "no"}>
              <p className="[overflow-wrap:anywhere]">
                Two cheap attempts on risky tickets:{" "}
                {board.attempts.off
                  ? "turned off by an admin."
                  : board.attempts.supported
                    ? "the record supports it, so CoderHelm may try a risky ticket twice on the lighter model and keep the one CI and people prefer. Each attempt gets half of the earned budget."
                    : "not used yet. It switches on only when the record shows two lighter attempts doing better for the tokens they use."}
              </p>
              {board.attempts.line && (
                <p className="mt-1 [overflow-wrap:anywhere]" data-testid="attempts-line">
                  {board.attempts.line}
                </p>
              )}
              {board.can_manage && (
                <div className="mt-2">
                  <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => void saveAttempts(!board.attempts?.off)}>
                    {board.attempts.off ? "Allow two attempts" : "Turn two attempts off"}
                  </button>
                </div>
              )}
            </div>
          )}
          <ul className="grid min-w-0 gap-3 lg:grid-cols-2">
            {board.agents.map((a) => (
              <AgentCard key={a.agent} a={a} canManage={board.can_manage} busy={busy} onAct={act} />
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}
