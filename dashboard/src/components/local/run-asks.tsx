"use client";

// Permission asks: a run on someone's machine asks for a command or a host
// its rules don't allow. The run page shows its own asks with the three
// answers; Your machine shows the recent asks, and its repos with what runs
// can do in each (the repo's own scripts, the person's own commands and
// hosts, suggestions to confirm, the person's Claude settings said once).

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Time } from "@/components/list/time";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { UndoIcon, XIcon } from "@/components/icons";
import { SectionHeading } from "@/components/page";
import { localApi, type AllowedCommand, type AllowedDomain, type Ask, type Machine, type Me } from "@/lib/local-runs";
import { serverWords, type AllowedTool } from "@/lib/own-mcp";
import { firstWordRefusal, groupByTool, inEveryRepo, LEFT_OUT_WORDS, planSuggestions, teamAllowsOnly, whyAllowed, type LeftOutWhy, type PersonalCommand } from "@/lib/run-rules";
import { breakParts, oneOrg, repoName } from "@/lib/repo-names";
import { Code } from "@/components/settings/code";
import { Select } from "@/components/select";
import { Ico, Pill } from "./parts";

function askLine(a: Ask): { verb: string; what: string } {
  if (a.kind === "command") return { verb: "Claude wants to run", what: a.subject };
  if (a.kind === "setup") return { verb: "Your setup command would run outside the sandbox:", what: a.subject };
  if (a.kind === "tool") {
    const head = a.subject.split(" ")[0] ?? a.subject;
    const [server, tool] = head.split("/");
    const args = a.subject.slice(head.length).trim();
    return { verb: `Claude wants to use ${tool ?? head} from your ${serverWords(server ?? "")}`, what: args || head };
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

/**
 * Your machine: what this machine's runs asked lately, the ones waiting for
 * an answer first. Shown only when there is something.
 */
export function MachineAsks({ machine: m, onChanged }: { machine: Machine; onChanged: () => void }) {
  const [asks, setAsks] = useState<Ask[]>([]);
  useEffect(() => {
    localApi.myAsks().then(setAsks).catch(() => setAsks([]));
  }, []);
  const mine = asks
    .filter((a) => a.device_id === m.device_id)
    .sort((a, b) => Number(b.answer === "pending") - Number(a.answer === "pending"))
    .slice(0, 5);
  if (!mine.length) return null;
  const waiting = mine.filter((a) => a.answer === "pending").length;
  return (
    <section aria-labelledby="asks-h" className="min-w-0" data-testid="machine-asks">
      <SectionHeading id="asks-h" count={waiting || mine.length}>
        {waiting ? "Waiting on you" : "Recent asks"}
      </SectionHeading>
      <p className="mt-1 text-sm text-fg-muted">Commands and hosts runs here asked for. Always in this repo adds one to the repo below.</p>
      <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {mine.map((a) => (
          <AskRow
            key={a.ask_id}
            a={a}
            showTicket
            onAnswered={(done) => {
              setAsks((xs) => xs.map((x) => (x.ask_id === done.ask_id ? done : x)));
              onChanged();
            }}
          />
        ))}
      </ul>
    </section>
  );
}

type Rule = { kind: "command"; item: AllowedCommand } | { kind: "domain"; item: AllowedDomain } | { kind: "tool"; item: AllowedTool };

const bare = (shape: string) => shape.replace(/ \*$/, "");

/** A repo's name that wraps only between words. */
function RepoName({ name }: { name: string }) {
  return (
    <span className="text-sm font-medium text-fg [overflow-wrap:normal]" data-testid="can-do-repo-name">
      {breakParts(name).map((p, i) => (
        <span key={i}>
          {p}
          <wbr />
        </span>
      ))}
    </span>
  );
}

/** Where a repo stands on this machine, in words beside its name. */
function RepoState({ r }: { r?: { ready: boolean; code?: string; tool?: string } }) {
  const [word, tone] = !r
    ? ["Checking", "text-fg-muted"]
    : r.ready
      ? ["Ready", "text-good"]
      : r.code === "toolchain_missing"
        ? [`Needs ${r.tool ?? "a tool"}`, "text-warn"]
        : r.code
          ? ["Not ready", "text-warn"]
          : ["Copies on its first run", "text-fg-muted"];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs ${tone}`} data-testid="can-do-repo-state">
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone === "text-good" ? "bg-good-solid" : tone === "text-warn" ? "bg-warn-solid" : "bg-line-strong"}`} />
      {word}
    </span>
  );
}

/** A command as a chip, with one small button: remove it, or allow it again. */
function Chip({ label, struck, action, onAction, disabled, testId, title }: { label: string; struck?: boolean; action?: string; onAction?: () => void; disabled?: boolean; testId?: string; title?: string }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center rounded-sm border border-line bg-inset" data-testid={testId} data-blocked={struck ? "true" : undefined} title={title}>
      <code className={`min-w-0 px-1.5 py-px font-mono text-code-inline [overflow-wrap:anywhere] ${struck ? "text-fg-muted line-through" : "text-fg-secondary"}`}>{label}</code>
      {action && onAction && (
        <button
          type="button"
          aria-label={action}
          title={action}
          disabled={disabled}
          onClick={onAction}
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-fg-muted hover:bg-hover hover:text-fg disabled:opacity-50 ${focusRing}`}
        >
          <Ico size="h-3 w-3">{struck ? <UndoIcon /> : <XIcon />}</Ico>
        </button>
      )}
    </span>
  );
}

/** One line of a repo row: a short label, then its chips. */
function Line({ label, children, testId }: { label: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5" data-testid={testId}>
      <span className="text-xs text-fg-muted max-sm:w-full">{label}</span>
      {children}
    </div>
  );
}

/** Chips grouped by tool: "git 7  [commit] [diff] ...". */
function ByTool({ items, chip }: { items: { shape: string }[]; chip: (shape: string) => ReactNode }) {
  return (
    <dl className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-[5rem_minmax(0,1fr)]" data-testid="can-do-by-tool">
      {groupByTool(items).map((g) => (
        <div key={g.tool} className="contents">
          <dt className="pt-0.5 text-xs text-fg-muted">
            <span className="font-mono text-fg-secondary">{g.tool}</span> <span className="text-numeric">{g.items.length}</span>
          </dt>
          <dd className="flex min-w-0 flex-wrap gap-1.5">{g.items.map((x) => chip(x.shape))}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The person's own Claude settings: the same commands suggested for every
 * repo, shown once. Collapsed to a count with Allow all; Review lists them by
 * tool, each one can be left out, and says what was left out and why.
 */
function FromYourSettings({ personal, left, busy, onAllow }: { personal: PersonalCommand[]; left: { shape: string; why: LeftOutWhy }[]; busy: boolean; onAllow: (shapes: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const chosen = personal.filter((p) => !skip.has(p.shape)).map((p) => p.shape);
  const n = personal.length;
  const whys = (Object.keys(LEFT_OUT_WORDS) as LeftOutWhy[]).map((why) => ({ why, shapes: left.filter((l) => l.why === why).map((l) => l.shape) })).filter((g) => g.shapes.length);
  return (
    <div className="px-4 py-3" data-testid="can-do-suggestions">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-fg">
            From your Claude settings: <span className="text-numeric">{n === 1 ? "1 command" : `${n} commands`}</span>
          </p>
          <p className="text-xs text-fg-muted">
            Suggested for every repo; runs ask first until you allow them.
            {left.length > 0 && ` ${left.length} more left out that a run wouldn't use.`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className={buttonClass("secondary", "sm")} disabled={busy || chosen.length === 0} onClick={() => onAllow(chosen)} data-testid="can-do-confirm">
            {chosen.length === n ? (n === 1 ? "Allow it" : `Allow all ${n}`) : `Allow ${chosen.length}`}
          </button>
          <button type="button" className={buttonClass("ghost", "sm")} aria-expanded={open} aria-controls="can-do-review" onClick={() => setOpen((o) => !o)} data-testid="can-do-review">
            {open ? "Hide" : "Review"}
          </button>
        </div>
      </div>
      {open && (
        <div id="can-do-review" className="mt-3 space-y-3 border-t border-line pt-3">
          <p className="text-xs text-fg-muted">Untick one to leave it out. Allowing one allows it in every repo it was suggested for.</p>
          <ByTool
            items={personal}
            chip={(shape) => {
              const on = !skip.has(shape);
              return (
                <label key={shape} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-1.5 py-px ${on ? "border-line-strong bg-inset" : "border-line"}`} data-testid="can-do-suggestion">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => setSkip((xs) => {
                      const next = new Set(xs);
                      if (next.has(shape)) next.delete(shape);
                      else next.add(shape);
                      return next;
                    })}
                    className="h-3.5 w-3.5 accent-accent-solid"
                  />
                  <code className={`font-mono text-code-inline ${on ? "text-fg-secondary" : "text-fg-muted line-through"}`}>{bare(shape)}</code>
                </label>
              );
            }}
          />
          {whys.length > 0 && (
            <div className="space-y-1.5" data-testid="can-do-left-out">
              <p className="text-xs font-medium text-fg-secondary">Left out</p>
              {whys.map((g) => (
                <p key={g.why} className="text-xs text-fg-muted">
                  {g.shapes.map((x, k) => (
                    <span key={x}>
                      <Code>{bare(x)}</Code>
                      {k < g.shapes.length - 1 ? " " : ""}
                    </span>
                  ))}{" "}
                  {LEFT_OUT_WORDS[g.why]}.
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Rules on in every repo: said once, with Review to see and remove them. */
function EveryRepo({ shapes, busy, onRemove }: { shapes: string[]; busy: boolean; onRemove: (shape: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="px-4 py-3" data-testid="can-do-everywhere">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 text-sm text-fg">
          <span className="font-medium">Allowed in every repo:</span> <span className="text-numeric">{shapes.length === 1 ? "1 command" : `${shapes.length} commands`}</span>
        </p>
        <button type="button" className={buttonClass("ghost", "sm")} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide" : "Review"}
        </button>
      </div>
      {open && (
        <div className="mt-3 border-t border-line pt-3">
          <ByTool items={shapes.map((shape) => ({ shape }))} chip={(shape) => <Chip key={shape} label={bare(shape)} action={`Remove ${shape} from every repo`} disabled={busy} onAction={() => onRemove(shape)} testId="can-do-rule" />} />
        </div>
      )}
    </div>
  );
}

/**
 * Your machine's repos and what runs can do in each: one row per repo with
 * its state, its own scripts (allowed by default, removable), the rules
 * saved for it and what its own Claude settings suggest. The person's own
 * Claude settings are the same for every repo, so their suggestions, and
 * rules on in every repo, are said once above the rows. `extra` goes at the
 * bottom of the list (clones found here but not picked).
 */
export function WhatRunsCanDo({ me, machine: m, onChanged, extra }: { me: Me; machine: Machine; onChanged: () => void; extra?: ReactNode }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [team, setTeam] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [addRepo, setAddRepo] = useState("");
  const [addShape, setAddShape] = useState("");
  useEffect(() => {
    localApi
      .policy()
      .then((p) => setTeam((p.allowable_commands ?? []).map((a) => a.shape)))
      .catch(() => setTeam([]));
  }, []);
  const all = me.settings.allowed_commands?.[m.device_id] ?? [];
  const allDomains = me.settings.allowed_domains?.[m.device_id] ?? [];
  const commands = all.filter((c) => c.on);
  const domains = allDomains.filter((d) => d.on);
  const allTools = me.settings.allowed_tools?.[m.device_id] ?? [];
  const tools = allTools.filter((t) => t.on);
  const off = new Set(all.filter((c) => !c.on).map((c) => `${c.repo} ${c.shape}`));
  const plan = planSuggestions(m.suggestions ?? [], new Set(all.map((c) => `${c.repo} ${c.shape}`)));
  const state = new Map(m.repos.map((r) => [r.repo, r]));
  const repos = Array.from(
    new Set([...m.repos.map((r) => r.repo), ...me.settings.repos, ...commands.map((c) => c.repo), ...domains.map((d) => d.repo), ...tools.map((t) => t.repo), ...plan.byRepo.keys(), ...plan.defaults.keys()]),
  ).sort((a, b) => a.localeCompare(b));
  const everywhere = inEveryRepo(commands, repos);
  // One repo keeps its full name; two or more under one org say the org once.
  const org = repos.length > 1 ? oneOrg(repos) : null;
  const narrowed = teamAllowsOnly(team);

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
  const remove = (r: Rule) =>
    r.kind === "command"
      ? save({ commands: all.filter((c) => !(c.repo === r.item.repo && c.shape === r.item.shape)) }, `Removed ${r.item.shape}`)
      : r.kind === "domain"
        ? save({ domains: allDomains.filter((d) => !(d.repo === r.item.repo && d.host === r.item.host)) }, `Removed ${r.item.host}`)
        : save({ tools: allTools.filter((t) => !(t.repo === r.item.repo && t.server === r.item.server && t.tool === r.item.tool)) }, `${r.item.tool} asks again`);
  const removeEverywhere = (shape: string) => save({ commands: all.filter((c) => c.shape !== shape) }, `Removed ${shape} from every repo`);
  /** A repo script runs by default; removing it saves it turned off, which runs deny. */
  const toggleDefault = (repo: string, shape: string, block: boolean) => {
    const rest = all.filter((c) => !(c.repo === repo && c.shape === shape));
    return save(
      { commands: block ? [...rest, { shape, repo, note: "Removed from the repo's defaults", on: false }] : rest },
      block ? `Runs won't run ${bare(shape)}` : `${bare(shape)} allowed again`,
    );
  };
  const allowPersonal = (shapes: string[]) => {
    const add = plan.personal.filter((p) => shapes.includes(p.shape)).flatMap((p) => p.repos.map((repo) => ({ shape: p.shape, repo, note: "From your Claude settings", on: true })));
    return save({ commands: [...all.filter((c) => !add.some((a) => a.repo === c.repo && a.shape === c.shape)), ...add] }, `${shapes.length === 1 ? "1 command" : `${shapes.length} commands`} allowed`);
  };
  const confirmRepo = (repo: string) => {
    const add = (plan.byRepo.get(repo) ?? []).map((s) => ({ shape: s.shape, repo: s.repo, note: `From ${s.from}`, on: true }));
    return save({ commands: [...all.filter((c) => !add.some((a) => a.repo === c.repo && a.shape === c.shape)), ...add] }, `${add.length === 1 ? "1 command" : `${add.length} commands`} allowed in ${repoName(repo, org)}`);
  };
  const add = () => {
    const shape = addShape.trim().replace(/\s+/g, " ");
    const repo = addRepo || repos[0] || "";
    const refused = firstWordRefusal(shape);
    if (!shape || !repo) return;
    if (refused) {
      toast(refused, "error");
      return;
    }
    const day = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const rest = all.filter((c) => !(c.repo === repo && c.shape === shape));
    void save({ commands: [...rest, { shape, repo, note: `You added it on ${day}`, on: true }] }, `${shape} allowed in ${repoName(repo, org)}`).then(() => {
      setAddShape("");
      setAdding(false);
    });
  };

  return (
    <section aria-labelledby="can-do-h" className="min-w-0" data-testid="what-runs-can-do">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <SectionHeading id="can-do-h" count={repos.length || undefined}>
            Repos
          </SectionHeading>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">
            {org && (
              <>
                All in <span className="font-medium text-fg-secondary" data-testid="can-do-org">{org}</span>.{" "}
              </>
            )}
            Runs build, test and lint with each repo&rsquo;s own scripts, in a sandbox that keeps writes in its own copy. Anything else, they ask you first.
          </p>
        </div>
        <Link href={`/machine/settings?id=${encodeURIComponent(m.device_id)}#repos`} className={buttonClass("secondary", "sm")}>
          Change repos
        </Link>
      </div>
      {narrowed && (
        <p className="mt-2 text-xs text-fg-secondary" data-testid="can-do-team-narrows">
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

      <div className="mt-3 min-w-0 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="machine-repos">
        {plan.personal.length > 0 && <FromYourSettings personal={plan.personal} left={plan.left} busy={busy} onAllow={(x) => void allowPersonal(x)} />}
        {everywhere.size > 0 && <EveryRepo shapes={[...everywhere].sort()} busy={busy} onRemove={(x) => void removeEverywhere(x)} />}
        {repos.length === 0 ? (
          <p className="px-4 py-3 text-sm text-fg-secondary" data-testid="can-do-empty">
            Every repo you can read. Each repo&rsquo;s own scripts show here after its first run, and so does anything you allow with <span className="font-medium text-fg">Always in this repo</span>.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {repos.map((repo) => {
              const rules: Rule[] = [
                ...commands.filter((c) => c.repo === repo && !everywhere.has(c.shape)).map((item) => ({ kind: "command" as const, item })),
                ...domains.filter((d) => d.repo === repo).map((item) => ({ kind: "domain" as const, item })),
                ...tools.filter((t) => t.repo === repo).map((item) => ({ kind: "tool" as const, item })),
              ];
              const sug = plan.byRepo.get(repo) ?? [];
              const defs = plan.defaults.get(repo) ?? [];
              const froms = Array.from(new Set(defs.map((d) => d.from)));
              const nothing = !rules.length && !sug.length && !defs.length;
              return (
                <li key={repo} className="grid min-w-0 gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-[14rem_minmax(0,1fr)]" data-testid="can-do-repo" data-repo={repo}>
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <RepoName name={repoName(repo, org)} />
                    <RepoState r={state.get(repo)} />
                  </div>
                  <div className="min-w-0 space-y-2">
                    {nothing && <p className="text-xs text-fg-muted">Its scripts show after its first run here.</p>}
                    {froms.map((from) => (
                      <Line key={from} label={`From ${from}`} testId="can-do-defaults">
                        {defs.filter((d) => d.from === from).map((d) => {
                          const blocked = off.has(`${d.repo} ${d.shape}`);
                          return (
                            <Chip
                              key={d.shape}
                              label={bare(d.shape)}
                              struck={blocked}
                              action={`${blocked ? "Allow again" : "Remove"} ${d.shape}`}
                              disabled={busy}
                              onAction={() => void toggleDefault(d.repo, d.shape, !blocked)}
                              testId="can-do-default"
                              title={blocked ? "Removed: runs won't run it" : undefined}
                            />
                          );
                        })}
                      </Line>
                    ))}
                    {rules.map((r) => {
                      const label = r.kind === "command" ? r.item.shape : r.kind === "domain" ? r.item.host : `${r.item.server}/${r.item.tool}`;
                      return (
                        <Line key={`${r.kind}:${label}`} label={r.kind === "command" ? "Runs" : r.kind === "domain" ? "Reaches" : "Calls"} testId="can-do-rule">
                          <Chip label={r.kind === "command" ? bare(label) : label} action={`Remove ${label}`} disabled={busy} onAction={() => void remove(r)} />
                          <span className="text-xs text-fg-muted" data-testid="can-do-why">
                            {whyAllowed(r.item.note, r.kind === "command" ? team : [], r.kind === "command" ? r.item.shape : "")}
                          </span>
                        </Line>
                      );
                    })}
                    {sug.length > 0 && (
                      <Line label="Its Claude settings suggest" testId="can-do-repo-suggestions">
                        {sug.map((s) => (
                          <Chip key={s.shape} label={bare(s.shape)} />
                        ))}
                        <button type="button" className={linkButton} disabled={busy} onClick={() => void confirmRepo(repo)} data-testid="can-do-confirm-repo">
                          Allow {sug.length === 1 ? "it" : `these ${sug.length}`}
                        </button>
                      </Line>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {extra}
        <div className="px-4 py-2.5" data-testid="can-do-add">
          {!adding ? (
            <button type="button" className={linkButton} onClick={() => setAdding(true)} disabled={busy || repos.length === 0}>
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
                <Select id="can-do-add-repo" aria-labelledby="can-do-add-repo-l" value={addRepo || repos[0] || ""} onChange={(v) => setAddRepo(v)} options={repos.map((r) => ({ value: r, label: repoName(r, org) }))} />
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
      </div>
      <p className="mt-2 text-xs text-fg-muted">
        Never allowed: cloud logins, <Code>kubectl</Code>, production databases, GitHub tokens, <Code>.env</Code> files, pushes, <Code>sudo</Code>, and <Code>curl</Code> to any host not allowed above.
      </p>
    </section>
  );
}
