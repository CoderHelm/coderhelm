"use client";

// Permission asks: a run on someone's machine asks for a command or a host
// its rules don't allow. The run page shows its own asks with the three
// answers; Your machine shows what runs can do in each repo (the built-in
// list, the person's own commands and hosts, suggestions to confirm) and
// the recent asks.

import { useCallback, useEffect, useState } from "react";
import { Time } from "@/components/list/time";
import { useToast } from "@/components/toast";
import { buttonClass, linkButton } from "@/components/ui";
import { localApi, type AllowedCommand, type AllowedDomain, type Ask, type Machine, type Me } from "@/lib/local-runs";
import type { AllowedTool } from "@/lib/own-mcp";
import { teamAllowsOnly, whyAllowed, firstWordRefusal } from "@/lib/run-rules";
import { Code } from "@/components/settings/code";
import { Select } from "@/components/select";
import { Pill } from "./parts";

function askLine(a: Ask): { verb: string; what: string } {
  if (a.kind === "command") return { verb: "Claude wants to run", what: a.subject };
  if (a.kind === "tool") {
    const head = a.subject.split(" ")[0] ?? a.subject;
    const [server, tool] = head.split("/");
    const args = a.subject.slice(head.length).trim();
    return { verb: `Claude wants to use ${tool ?? head} from your ${server ?? ""} MCP`, what: args || head };
  }
  return { verb: a.learned ? "Claude couldn't reach" : "Claude wants to reach", what: a.subject };
}

function AnswerPill({ a }: { a: Ask }) {
  switch (a.answer) {
    case "pending":
      return <Pill tone="waiting" label="Waiting for you" testId="ask-state" />;
    case "once":
      return <Pill tone="success" label="Allowed once" icon="check" testId="ask-state" />;
    case "always":
      return <Pill tone="success" label={a.learned ? "Allowed in this repo" : "Always in this repo"} icon="check" testId="ask-state" />;
    case "deny":
      return <Pill tone="neutral" label={a.learned ? "Kept blocked" : "Denied"} icon="ban" testId="ask-state" />;
    default:
      return <Pill tone="muted" label="No answer, denied" testId="ask-state" />;
  }
}

/** One ask with its answers while it waits. */
function AskRow({ a, onAnswered, showTicket, compact }: { a: Ask; onAnswered: (a: Ask) => void; showTicket?: boolean; compact?: boolean }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const { verb, what } = askLine(a);
  const answer = async (choice: "once" | "always" | "deny") => {
    setBusy(choice);
    try {
      const done = await localApi.answerAsk(a.run_id, a.ask_id, choice);
      onAnswered(done);
      toast(done.answer === "deny" ? "Denied" : done.answer === "always" ? "Allowed for this repo" : "Allowed once", "success");
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't answer. Try again in a moment.", "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <li className="px-4 py-3" data-testid="ask-row" data-answer={a.answer}>
      <div className={compact ? "flex flex-col items-start gap-2" : "flex flex-wrap items-start justify-between gap-x-3 gap-y-2"}>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-fg">
            {verb} <Code className="text-fg">{what}</Code>
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">
            {showTicket && <>{a.ticket_key} · </>}
            {a.repo} · {a.learned ? "blocked" : "asked"} <Time iso={a.asked_at} />
          </p>
          {a.learned && a.answer === "pending" && (
            <p className="mt-1 text-xs text-fg-secondary">The run went on without it. Your answer is for the next runs in this repo.</p>
          )}
          {a.note && <p className="mt-1 text-xs text-fg-secondary">{a.note}</p>}
        </div>
        <AnswerPill a={a} />
      </div>
      {a.answer === "pending" && a.learned && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {a.can_always ? (
            <button type="button" className={buttonClass("primary", "sm")} disabled={!!busy} onClick={() => void answer("always")} data-testid="ask-always">
              Allow in this repo
            </button>
          ) : (
            <p className="w-full text-xs text-fg-muted">It looks like a production host, so it can&rsquo;t be allowed for good.</p>
          )}
          <button type="button" className={buttonClass(a.can_always ? "ghost" : "secondary", "sm")} disabled={!!busy} onClick={() => void answer("deny")} data-testid="ask-deny">
            Keep blocked
          </button>
        </div>
      )}
      {a.answer === "pending" && !a.learned && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" className={buttonClass("primary", "sm")} disabled={!!busy} onClick={() => void answer("once")} data-testid="ask-once">
            Allow once
          </button>
          {a.can_always && (
            <button type="button" className={buttonClass("secondary", "sm")} disabled={!!busy} onClick={() => void answer("always")} data-testid="ask-always">
              Always in this repo
            </button>
          )}
          <button type="button" className={buttonClass("ghost", "sm")} disabled={!!busy} onClick={() => void answer("deny")} data-testid="ask-deny">
            Deny
          </button>
        </div>
      )}
    </li>
  );
}

/** The run page's asks: shown only when the run asked something. */
export function RunAsks({ runId, first }: { runId: string; first: string }) {
  const [asks, setAsks] = useState<Ask[] | null>(null);
  const load = useCallback(() => {
    localApi.runAsks(runId).then(setAsks).catch(() => setAsks([]));
  }, [runId]);
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);
  if (!asks || asks.length === 0) return null;
  const waiting = asks.filter((a) => a.answer === "pending" && !a.learned).length;
  const open = asks.filter((a) => a.answer === "pending").length;
  return (
    <section aria-labelledby="asks-h" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="run-asks">
      <div className="border-b border-line px-4 py-3">
        <h2 id="asks-h" className="text-sm font-semibold text-fg">
          {open ? `Asking ${first}` : "What it asked"}
        </h2>
        <p className="mt-0.5 text-xs text-fg-muted">
          {waiting
            ? "The run waits up to 10 minutes for an answer, then goes on without it."
            : "Things this run's rules don't allow on their own. Runs never ask about credentials, pushes or containers."}
        </p>
      </div>
      <ul className="divide-y divide-line">
        {asks.map((a) => (
          <AskRow key={a.ask_id} a={a} onAnswered={(done) => setAsks((xs) => (xs ?? []).map((x) => (x.ask_id === done.ask_id ? done : x)))} />
        ))}
      </ul>
    </section>
  );
}

type Rule = { kind: "command"; item: AllowedCommand } | { kind: "domain"; item: AllowedDomain } | { kind: "tool"; item: AllowedTool };

/**
 * Your machine: what runs can do in each repo. The built-in list, the
 * person's own commands and hosts (removable), suggestions to confirm
 * once, and the recent asks.
 */
export function WhatRunsCanDo({ me, machine: m, onChanged }: { me: Me; machine: Machine; onChanged: () => void }) {
  const { toast } = useToast();
  const [asks, setAsks] = useState<Ask[]>([]);
  const [busy, setBusy] = useState(false);
  const [team, setTeam] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [addRepo, setAddRepo] = useState("");
  const [addShape, setAddShape] = useState("");
  useEffect(() => {
    localApi.myAsks().then(setAsks).catch(() => setAsks([]));
    localApi
      .policy()
      .then((p) => setTeam((p.allowable_commands ?? []).map((a) => a.shape)))
      .catch(() => setTeam([]));
  }, []);
  const commands = (me.settings.allowed_commands?.[m.device_id] ?? []).filter((c) => c.on);
  const domains = (me.settings.allowed_domains?.[m.device_id] ?? []).filter((d) => d.on);
  const tools = (me.settings.allowed_tools?.[m.device_id] ?? []).filter((t) => t.on);
  const have = new Set(commands.map((c) => `${c.repo} ${c.shape}`));
  const off = new Set((me.settings.allowed_commands?.[m.device_id] ?? []).filter((c) => !c.on).map((c) => `${c.repo} ${c.shape}`));
  const defaults = (m.suggestions ?? []).filter((s) => s.default);
  const suggestions = (m.suggestions ?? []).filter((s) => !s.default && !have.has(`${s.repo} ${s.shape}`));
  const repos = Array.from(new Set([...commands.map((c) => c.repo), ...domains.map((d) => d.repo), ...tools.map((t) => t.repo), ...suggestions.map((s) => s.repo), ...defaults.map((s) => s.repo)])).sort();
  const machineRepos = Array.from(new Set([...m.repos.map((r) => r.repo), ...me.settings.repos, ...repos])).sort();
  const narrowed = teamAllowsOnly(team);
  const mineAsks = asks.filter((a) => a.device_id === m.device_id).slice(0, 5);

  const save = async (next: { commands?: AllowedCommand[]; domains?: AllowedDomain[]; tools?: AllowedTool[] }, said: string) => {
    setBusy(true);
    try {
      await localApi.saveSettings({
        ...me.settings,
        allowed_commands: next.commands ? { ...(me.settings.allowed_commands ?? {}), [m.device_id]: next.commands } : me.settings.allowed_commands,
        allowed_domains: next.domains ? { ...(me.settings.allowed_domains ?? {}), [m.device_id]: next.domains } : me.settings.allowed_domains,
        allowed_tools: next.tools ? { ...(me.settings.allowed_tools ?? {}), [m.device_id]: next.tools } : me.settings.allowed_tools,
      });
      toast(said, "success");
      onChanged();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't save that. Try again in a moment.", "error");
    } finally {
      setBusy(false);
    }
  };
  const all = me.settings.allowed_commands?.[m.device_id] ?? [];
  const allDomains = me.settings.allowed_domains?.[m.device_id] ?? [];
  const allTools = me.settings.allowed_tools?.[m.device_id] ?? [];
  const remove = (r: Rule) =>
    r.kind === "command"
      ? save({ commands: all.filter((c) => !(c.repo === r.item.repo && c.shape === r.item.shape)) }, `Removed ${r.item.shape}`)
      : r.kind === "domain"
        ? save({ domains: allDomains.filter((d) => !(d.repo === r.item.repo && d.host === r.item.host)) }, `Removed ${r.item.host}`)
        : save({ tools: allTools.filter((t) => !(t.repo === r.item.repo && t.server === r.item.server && t.tool === r.item.tool)) }, `${r.item.tool} asks again`);
  /** A repo script runs by default; removing it saves it turned off, which runs deny. */
  const toggleDefault = (repo: string, shape: string, block: boolean) => {
    const rest = all.filter((c) => !(c.repo === repo && c.shape === shape));
    return save(
      { commands: block ? [...rest, { shape, repo, note: "Removed from the repo's defaults", on: false }] : rest },
      block ? `Runs won't run ${shape.replace(/ \*$/, "")}` : `${shape.replace(/ \*$/, "")} allowed again`,
    );
  };
  const add = () => {
    const shape = addShape.trim().replace(/\s+/g, " ");
    const repo = addRepo || machineRepos[0] || "";
    const refused = firstWordRefusal(shape);
    if (!shape || !repo) return;
    if (refused) {
      toast(refused, "error");
      return;
    }
    const day = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const rest = all.filter((c) => !(c.repo === repo && c.shape === shape));
    void save({ commands: [...rest, { shape, repo, note: `You added it on ${day}`, on: true }] }, `${shape} allowed in ${repo}`).then(() => {
      setAddShape("");
      setAdding(false);
    });
  };
  const confirm = (repo: string) => {
    const add = suggestions.filter((s) => s.repo === repo).map((s) => ({ shape: s.shape, repo: s.repo, note: `From ${s.from}`, on: true }));
    return save({ commands: [...all.filter((c) => !add.some((a) => a.repo === c.repo && a.shape === c.shape)), ...add] }, `${add.length === 1 ? "1 command" : `${add.length} commands`} allowed in ${repo}`);
  };

  return (
    <section aria-labelledby="can-do-h" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="what-runs-can-do">
      <div className="border-b border-line px-4 py-3">
        <h2 id="can-do-h" className="text-sm font-semibold text-fg">What runs can do in each repo</h2>
        <p className="mt-0.5 text-xs text-fg-muted">
          Runs build, test, lint and format with the repo&rsquo;s own tools and scripts, in a sandbox that keeps writes in its own copy. Anything else, they ask you first, and <span className="font-medium text-fg-secondary">Always in this repo</span> adds it here.
        </p>
        {narrowed && (
          <p className="mt-1.5 text-xs text-fg-secondary" data-testid="can-do-team-narrows">
            Your team allows only{" "}
            {team.slice(0, 4).map((a, k, shown) => (
              <span key={a}>
                <Code>{a.trim()}</Code>
                {k < shown.length - 2 ? ", " : k === shown.length - 2 ? (team.length > shown.length ? ", " : " and ") : ""}
              </span>
            ))}
            {team.length > 4 ? ` and ${team.length - 4} more` : ""} for good; anything else runs ask about each time.
          </p>
        )}
      </div>

      {repos.length === 0 ? (
        <p className="px-4 py-3 text-xs text-fg-muted" data-testid="can-do-empty">
          Nothing beyond the built-in tools yet. The repos&rsquo; own scripts show here once this machine has a copy, and so does anything you allow with <span className="font-medium text-fg">Always in this repo</span>.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {repos.map((repo) => {
            const rules: Rule[] = [
              ...commands.filter((c) => c.repo === repo).map((item) => ({ kind: "command" as const, item })),
              ...domains.filter((d) => d.repo === repo).map((item) => ({ kind: "domain" as const, item })),
              ...tools.filter((t) => t.repo === repo).map((item) => ({ kind: "tool" as const, item })),
            ];
            const sug = suggestions.filter((s) => s.repo === repo);
            const defs = defaults.filter((s) => s.repo === repo);
            return (
              <li key={repo} className="px-4 py-3" data-testid="can-do-repo">
                <p className="truncate text-sm font-medium text-fg">{repo}</p>
                {rules.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {rules.map((r) => {
                      const label = r.kind === "command" ? r.item.shape : r.kind === "domain" ? r.item.host : `${r.item.server}/${r.item.tool}`;
                      return (
                        <li key={`${r.kind}:${label}`} className="flex items-start justify-between gap-3" data-testid="can-do-rule">
                          <span className="min-w-0">
                            <span className="mr-2 text-xs text-fg-muted">{r.kind === "command" ? "Runs" : r.kind === "domain" ? "Reaches" : "Calls"}</span>
                            <Code>{label}</Code>
                            <span className="block text-xs text-fg-muted" data-testid="can-do-why">
                              {whyAllowed(r.item.note, r.kind === "command" ? team : [], r.kind === "command" ? r.item.shape : "")}
                            </span>
                          </span>
                          <button type="button" className={`${linkButton} shrink-0`} disabled={busy} onClick={() => void remove(r)} aria-label={`Remove ${label}`}>
                            Remove
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {defs.length > 0 && (
                  <div className="mt-2" data-testid="can-do-defaults">
                    <p className="text-xs text-fg-muted">The repo&rsquo;s own scripts, allowed by default</p>
                    <ul className="mt-1.5 space-y-1.5">
                      {defs.map((d) => {
                        const blocked = off.has(`${d.repo} ${d.shape}`);
                        return (
                          <li key={d.shape} className="flex items-start justify-between gap-3" data-testid="can-do-default" data-blocked={blocked}>
                            <span className={`min-w-0 ${blocked ? "line-through decoration-fg-muted" : ""}`}>
                              <Code>{d.shape.replace(/ \*$/, "")}</Code>
                              <span className="block text-xs text-fg-muted">{blocked ? "Removed: runs won&rsquo;t run it" : `From ${d.from}`}</span>
                            </span>
                            <button type="button" className={`${linkButton} shrink-0`} disabled={busy} onClick={() => void toggleDefault(d.repo, d.shape, !blocked)} aria-label={`${blocked ? "Allow again" : "Remove"} ${d.shape}`}>
                              {blocked ? "Allow again" : "Remove"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                {sug.length > 0 && (
                  <div className="mt-3 rounded-md border border-line bg-raised px-3 py-2.5" data-testid="can-do-suggestions">
                    <p className="text-xs font-medium text-fg-secondary">Suggested from your setup</p>
                    <ul className="mt-1.5 space-y-2">
                      {sug.map((s) => (
                        <li key={s.shape} className="min-w-0 text-sm">
                          <Code>{s.shape}</Code>
                          <span className="block text-xs text-fg-muted">From {s.from}</span>
                        </li>
                      ))}
                    </ul>
                    <button type="button" className={`${buttonClass("secondary", "sm")} mt-2.5`} disabled={busy} onClick={() => void confirm(repo)} data-testid="can-do-confirm">
                      Allow {sug.length === 1 ? "it" : `these ${sug.length}`}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="border-t border-line px-4 py-2.5" data-testid="can-do-add">
        {!adding ? (
          <button type="button" className={linkButton} onClick={() => setAdding(true)} disabled={busy || machineRepos.length === 0}>
            Add a command
          </button>
        ) : (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <div className="flex min-w-0 flex-col gap-1 text-xs text-fg-muted">
              <span id="can-do-add-repo-l">Repo</span>
              <Select id="can-do-add-repo" aria-labelledby="can-do-add-repo-l" value={addRepo || machineRepos[0] || ""} onChange={(v) => setAddRepo(v)} options={machineRepos.map((r) => ({ value: r, label: r }))} />
            </div>
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-fg-muted">
              Command
              <input
                className="h-8 min-w-0 rounded-md border border-line bg-control px-2 text-sm text-fg"
                placeholder="make test-integration *"
                value={addShape}
                onChange={(e) => setAddShape(e.target.value)}
                data-testid="can-do-add-shape"
                autoFocus
              />
            </label>
            <button type="submit" className={buttonClass("secondary", "sm")} disabled={busy || !addShape.trim()} data-testid="can-do-add-save">
              Allow
            </button>
            <button type="button" className={linkButton} onClick={() => setAdding(false)}>
              Cancel
            </button>
          </form>
        )}
      </div>

      {mineAsks.length > 0 && (
        <div className="border-t border-line">
          <h3 className="px-4 pt-3 text-xs font-medium text-fg-secondary">Recent asks</h3>
          <ul className="divide-y divide-line">
            {mineAsks.map((a) => (
              <AskRow key={a.ask_id} a={a} showTicket compact onAnswered={(done) => { setAsks((xs) => xs.map((x) => (x.ask_id === done.ask_id ? done : x))); onChanged(); }} />
            ))}
          </ul>
        </div>
      )}
      <p className="border-t border-line px-4 py-2.5 text-xs text-fg-muted">
        Never allowed: cloud logins, <Code>kubectl</Code>, production databases, GitHub tokens, <Code>.env</Code> files, pushes, <Code>curl</Code> and <Code>sudo</Code>.
      </p>
    </section>
  );
}
