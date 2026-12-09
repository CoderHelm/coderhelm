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
// budget, never past the team's limits), its settled value per dollar, how
// many results are settled and how many are still provisional, and why it
// moved. Admins retire, restore and pin a strategy, and lift a hold the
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

const factorText = (f: number) => `${f.toFixed(2).replace(/0$/, "")}x`;
const perDollar = (v: number | null) => (v == null ? "no results yet" : `${v >= 0 ? "" : "−"}${Math.abs(v).toFixed(2)} per $1`);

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
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-fg-muted">Budget</dt>
          <dd className="tabular-nums text-fg" data-testid={`factor-${agent}-${s.key}`}>{factorText(s.factor)}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-muted">Value per dollar</dt>
          <dd className="tabular-nums text-fg">{perDollar(s.per_dollar)}</dd>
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
      description="Each way an agent can do its work competes on what its results are worth per dollar. A strategy that delivers earns up to twice its base budget, one that does not earns half, and one that is clearly worse than the best is retired. Only what people, CI, merges that stay, reverts and incidents did counts."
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
              Independent check: a random {Math.round(check.sample_share * 100)}% of credited results is read again by a model of a different family. {check.checked.toLocaleString()} checked, {(check.disagreed + check.contradicted).toLocaleString()} disagreed with the credit
              {check.checked > 0 ? ` (${Math.round(check.rate * 100)}%, tolerance ${Math.round(check.tolerance * 100)}%)` : ""}.
            </p>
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
