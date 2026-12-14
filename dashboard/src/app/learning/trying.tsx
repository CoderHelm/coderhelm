"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api, type StrategyBoard, type TryingAgent, type TryingExperiment } from "@/lib/api";
import { Section } from "@/components/page";
import { StatusPill } from "@/components/status-pill";
import { useConfirm } from "@/components/confirm-dialog";
import { focusRing, smallSecondaryButton } from "@/components/ui";

// "What it's trying now": per agent, what runs now (the way of working and
// the model, by name), then its experiments in two groups, other ways of
// working and other models, each against the standard way in two plain
// numbers (how much of the work was kept, tokens per result) with how sure
// in words. Experiments still gathering results are one compact row each
// with their progress and when a verdict is likely. The words come from the
// server (`trying` on GET /api/learning/strategies), the same the MCP
// learning_trying tool answers with.

const TONE: Record<string, "success" | "error" | "neutral" | "info"> = {
  better: "success",
  worse: "error",
  same: "neutral",
  gathering: "info",
  stopped: "neutral",
};

type Act = (what: "pin" | "unpin" | "stop" | "restore", agent: TryingAgent, key: string, label: string) => void;

function Progress({ have, need, label }: { have: number; need: number; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round((have / Math.max(1, need)) * 100)));
  return (
    <span
      className="inline-block h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-line align-middle"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={need}
      aria-valuenow={have}
    >
      <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
    </span>
  );
}

function Actions({ agent, x, busy, onAct }: { agent: TryingAgent; x: TryingExperiment; busy: boolean; onAct: Act }) {
  const buttons: { what: "pin" | "unpin" | "stop" | "restore"; label: string }[] = [];
  if (x.actions.pin) buttons.push({ what: "pin", label: "Pin" });
  if (x.actions.unpin) buttons.push({ what: "unpin", label: "Unpin" });
  if (x.actions.stop) buttons.push({ what: "stop", label: "Stop" });
  if (x.actions.restore) buttons.push({ what: "restore", label: "Restore" });
  if (buttons.length === 0) return null;
  return (
    <div className="flex shrink-0 flex-wrap gap-2">
      {buttons.map((b) => (
        <button
          key={b.what}
          type="button"
          className={smallSecondaryButton}
          disabled={busy}
          onClick={() => onAct(b.what, agent, x.key, title(x))}
          data-testid={`trying-${b.what}-${agent.agent}-${x.key}`}
        >
          {b.label}
          <span className="sr-only"> {title(x)}</span>
        </button>
      ))}
    </div>
  );
}

/** An experiment's name: a model by its name, a way by its label. */
const title = (x: TryingExperiment) => (x.kind === "model" && x.model_name ? x.model_name : x.label);

/** A decided or stopped experiment: its state, the two numbers, how sure. */
function Decided({ agent, x, busy, onAct }: { agent: TryingAgent; x: TryingExperiment; busy: boolean; onAct: Act }) {
  const hover = `${x.numbers.results} results, ${x.numbers.tries} tries${x.numbers.chance_better != null ? `, ${Math.round(x.numbers.chance_better * 100)}% chance it beats the other ways` : ""}`;
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4" data-testid={`trying-${agent.agent}-${x.key}`} data-state={x.state} title={hover}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-fg [overflow-wrap:anywhere]">
          {title(x)}
          {x.kind === "model" && x.model_name && <span className="text-xs font-normal text-fg-muted">{x.label.toLowerCase()}</span>}
          <StatusPill tone={TONE[x.state] ?? "neutral"}>{x.state_label}</StatusPill>
          {x.pinned && <StatusPill tone="info">Pinned</StatusPill>}
        </p>
        <p className="mt-1 text-sm text-fg [overflow-wrap:anywhere]">{x.headline}</p>
        {(x.sure || x.second || x.note) && (
          <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]">
            {[x.sure, x.second?.line, x.note].filter(Boolean).join(" ")}
          </p>
        )}
        <p className="sr-only">{hover}</p>
      </div>
      <Actions agent={agent} x={x} busy={busy} onAct={onAct} />
    </li>
  );
}

/** Experiments still gathering: one compact row each. */
function Gathering({ agent, group, list, busy, onAct }: { agent: TryingAgent; group: string; list: TryingExperiment[]; busy: boolean; onAct: Act }) {
  if (list.length === 0) return null;
  return (
    <li className="py-3" data-testid={`trying-gathering-${agent.agent}-${group}`}>
      <p className="text-xs text-fg-muted">Gathering results ({list.length})</p>
      <ul className="mt-1 space-y-2">
        {list.map((x) => (
          <li key={x.key} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4" data-testid={`trying-${agent.agent}-${x.key}`} data-state={x.state}>
            <div className="min-w-0 text-sm">
              <span className="font-medium text-fg">{title(x)}</span>
              {x.kind === "model" && x.model_name && <span className="ml-1 text-xs text-fg-muted">{x.label.toLowerCase()}</span>}
              {x.pinned && (
                <span className="ml-2">
                  <StatusPill tone="info">Pinned</StatusPill>
                </span>
              )}
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-fg-muted">
                <Progress have={x.progress.have} need={x.progress.need} label={`${x.progress.have} of ${x.progress.need} results`} />
                <span className="tabular-nums">
                  {x.progress.have} of {x.progress.need} results
                </span>
                {x.eta && <span className="[overflow-wrap:anywhere]">{x.eta}</span>}
              </span>
              {(x.second || x.note) && <span className="mt-0.5 block text-xs text-fg-muted [overflow-wrap:anywhere]">{[x.second?.line, x.note].filter(Boolean).join(" ")}</span>}
            </div>
            <Actions agent={agent} x={x} busy={busy} onAct={onAct} />
          </li>
        ))}
      </ul>
    </li>
  );
}

function Group({ heading, sub, agent, list, busy, onAct, testid }: { heading: string; sub?: ReactNode; agent: TryingAgent; list: TryingExperiment[]; busy: boolean; onAct: Act; testid: string }) {
  if (list.length === 0) return null;
  const decided = list.filter((x) => x.state !== "gathering");
  const gathering = list.filter((x) => x.state === "gathering");
  return (
    <div className="mt-3" data-testid={testid}>
      <h4 className="text-xs font-medium text-fg-muted">{heading}</h4>
      {sub && <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]">{sub}</p>}
      <ul className="divide-y divide-line">
        {decided.map((x) => (
          <Decided key={x.key} agent={agent} x={x} busy={busy} onAct={onAct} />
        ))}
        <Gathering agent={agent} group={testid.replace(`-${agent.agent}`, "").replace("trying-", "")} list={gathering} busy={busy} onAct={onAct} />
      </ul>
    </div>
  );
}

function AgentCard({ a, busy, onAct, settingsLink }: { a: TryingAgent; busy: boolean; onAct: Act; settingsLink: string }) {
  return (
    <li className="rounded-lg border border-line bg-surface p-4" data-testid={`trying-agent-${a.agent}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-fg">{a.name}</h3>
          <p className="mt-0.5 text-sm text-fg [overflow-wrap:anywhere]" data-testid={`trying-now-${a.agent}`}>
            <span className="text-fg-muted">Now: </span>
            {a.now}
            {a.pinned && (
              <span className="ml-2">
                <StatusPill tone="info">Pinned by your team</StatusPill>
              </span>
            )}
          </p>
          <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]">{a.standard.line}</p>
        </div>
        {(a.standard.actions.pin || a.standard.actions.unpin) && (
          <button
            type="button"
            className={`${smallSecondaryButton} shrink-0 self-start`}
            disabled={busy}
            onClick={() => onAct(a.standard.actions.unpin ? "unpin" : "pin", a, a.standard.key, "the standard way")}
            data-testid={`trying-${a.standard.actions.unpin ? "unpin" : "pin"}-${a.agent}-standard`}
          >
            {a.standard.actions.unpin ? "Unpin the standard way" : "Keep the standard way"}
          </button>
        )}
      </div>
      <Group heading="Ways of working" agent={a} list={a.ways} busy={busy} onAct={onAct} testid={`trying-ways-${a.agent}`} />
      <Group
        heading="Models"
        sub={
          <>
            From your model settings{a.allowed_models.length > 0 ? `: ${a.allowed_models.join(" and ")} allowed for this step` : ""}.{" "}
            <Link href={settingsLink} className={`underline underline-offset-2 hover:text-fg ${focusRing}`}>
              Model settings
            </Link>
          </>
        }
        agent={a}
        list={a.models}
        busy={busy}
        onAct={onAct}
        testid={`trying-models-${a.agent}`}
      />
    </li>
  );
}

const CONFIRM: Record<"pin" | "unpin" | "stop" | "restore", (name: string, agent: string) => { title: string; message: string; confirmLabel: string; destructive?: boolean }> = {
  pin: (n, a) => ({ title: `Pin ${n}?`, message: `${a} uses ${n} every time and its other experiments pause until you unpin it.`, confirmLabel: "Pin" }),
  unpin: (n, a) => ({ title: `Unpin ${n}?`, message: `${a} goes back to trying its experiments and gives more work to what your team keeps.`, confirmLabel: "Unpin" }),
  stop: (n, a) => ({ title: `Stop ${n}?`, message: `${a} stops trying it. Its results are kept and you can restore it.`, confirmLabel: "Stop", destructive: true }),
  restore: (n, a) => ({ title: `Restore ${n}?`, message: `${a} may try it again.`, confirmLabel: "Restore" }),
};

export function Trying({ board, reload }: { board: StrategyBoard | null; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { confirm } = useConfirm();
  if (!board) return null;
  const t = board.trying;
  const act: Act = async (what, agent, key, name) => {
    const ok = await confirm(CONFIRM[what](name, agent.name));
    if (ok !== "primary") return;
    setBusy(true);
    setError("");
    try {
      if (what === "pin") await api.pinVariant(agent.agent, key);
      else if (what === "unpin") await api.pinVariant(agent.agent, null);
      else if (what === "stop") await api.retireStrategy(agent.agent, key);
      else await api.restoreStrategy(agent.agent, key);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section
      title="What it's trying now"
      id="trying"
      description="Each agent has a standard way of working on the model your settings give it. CoderHelm tries other ways and the other models your settings allow on real work, compares how much of the work your team kept and the tokens it used, and gives more work to what does better."
      actions={
        <Link href="/learning?view=details&section=strategies" className={`text-sm text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}>
          Every way and its budget
        </Link>
      }
    >
      {!t ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">Update CoderHelm to see what each agent is trying. The details below still list every way and its budget.</p>
      ) : t.agents.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted" data-testid="trying-empty">
          Nothing is being tried yet. Experiments start once an agent has done some work the standard way.
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-fg-muted" data-testid="trying-summary">
            {t.summary} A verdict needs {t.verdict_needs} results.
          </p>
          {error && (
            <p className="mb-3 text-sm text-bad" role="alert">
              {error}
            </p>
          )}
          <ul className="space-y-3" data-testid="trying-list">
            {t.agents.map((a) => (
              <AgentCard key={a.agent} a={a} busy={busy} onAct={act} settingsLink={t.settings_link ?? "/settings/models"} />
            ))}
          </ul>
          {t.second_reading && (
            <p className="mt-3 text-xs text-fg-muted" data-testid="trying-second-reading">
              Second readings for the reviewer: {t.second_reading.line}{" "}
              <Link href="/learning?view=details&section=strategies#second-reading" className={`underline underline-offset-2 hover:text-fg ${focusRing}`}>
                {t.second_reading.enabled ? "Change" : "What they are"}
              </Link>
            </p>
          )}
        </>
      )}
    </Section>
  );
}
