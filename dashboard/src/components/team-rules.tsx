"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type TeamRule } from "@/lib/api";
import type { StatedRules } from "@/lib/brain";
import { useCan } from "@/hooks/use-can";
import { InlineCode } from "./inline-code";
import { useToast } from "./toast";
import { focusRing, smallPrimaryButton, smallSecondaryButton } from "./ui";

/** A rule's words as compared: lower case, words only. */
export function ruleKey(text: string): string {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(" ");
}

/** Where a rule holds, in words. */
export function scopeWords(repos: string[]): string {
  if (repos.length === 0) return "Every repository";
  return repos.map((r) => r.split("/")[1] ?? r).join(", ");
}

const PLACE: Record<TeamRule["source"]["kind"], string> = {
  chat: "in Chat",
  mcp: "from an app",
  review: "in a review",
  settings: "in Settings",
};

function day(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Who stated a rule and where ("dana@acme.dev in Chat"). */
export function statedBy(r: TeamRule): string {
  const where = r.source.kind === "review" && r.source.place ? `on ${r.source.place}` : r.source.kind === "mcp" && r.source.place ? `from ${r.source.place}` : PLACE[r.source.kind] ?? "";
  return `${r.source.by || "Someone"} ${where}`.trim();
}

/** Who stated a rule, where and when, in one line ("dana@acme.dev in Chat, Dec 9"). */
export function sourceLine(r: TeamRule): string {
  const when = day(r.created_at);
  return `${statedBy(r)}${when ? `, ${when}` : ""}`;
}

/** The link back to where a rule was stated: a dashboard path stays in the app, a URL opens GitHub. */
export function SourceLink({ rule, children }: { rule: TeamRule; children: React.ReactNode }) {
  const href = rule.source.link;
  if (!href) return <>{children}</>;
  const cls = `text-accent underline underline-offset-2 hover:text-accent-strong ${focusRing}`;
  return href.startsWith("/") ? (
    <Link href={href} className={cls}>
      {children}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {children}
    </a>
  );
}

function ScopeChips({ repos }: { repos: string[] }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {(repos.length ? repos : [""]).map((r) => (
        <span key={r || "all"} className="rounded-full border border-line px-2 py-0.5 text-xs text-fg-muted" title={r || "Every repository"}>
          {r ? r.split("/")[1] ?? r : "Every repository"}
        </span>
      ))}
    </span>
  );
}

/**
 * Under a Chat answer: the standing rules the question stated, each with
 * the repositories it names, kept as team rules with one confirm.
 */
export function StatedRulesCard({ card }: { card: StatedRules }) {
  const { toast } = useToast();
  const [picked, setPicked] = useState<boolean[]>(() => card.items.map(() => true));
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Rules already kept (this card was confirmed earlier, or the team keeps the same words).
  useEffect(() => {
    let live = true;
    api
      .listTeamRules()
      .then((r) => live && setKept(new Set(r.rules.filter((x) => x.status === "kept").map((x) => ruleKey(x.text)))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const open = card.items.map((it, i) => ({ it, i })).filter(({ it }) => !kept.has(ruleKey(it.text)));
  const chosen = open.filter(({ i }) => picked[i]);
  const allKept = open.length === 0;

  const keep = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const r = await api.addTeamRules(
        chosen.map(({ it }) => it),
        { kind: "chat", place: "Chat", link: card.thread ? `/chat?thread=${encodeURIComponent(card.thread)}` : "/chat" },
      );
      setKept((k) => new Set([...k, ...r.added.map((x) => ruleKey(x.text)), ...r.already.map((x) => ruleKey(x.text)), ...chosen.map(({ it }) => ruleKey(it.text))]));
      toast(`Kept ${r.added.length} ${r.added.length === 1 ? "rule" : "rules"}`);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The rules weren't kept. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-line bg-surface p-4" data-testid="stated-rules">
      <p className="text-sm font-medium text-fg">
        {allKept ? "Kept as team rules" : card.items.length === 1 ? "Keep this as a team rule?" : `Keep these ${card.items.length} as team rules?`}
      </p>
      <p className="mt-1 text-sm text-fg-muted">
        {allKept
          ? "The planner, coder and reviewer follow them from the next run."
          : "The planner, coder and reviewer follow kept rules, in the repositories each one names."}
      </p>
      <ul className="mt-3 space-y-2">
        {card.items.map((it, i) => {
          const done = kept.has(ruleKey(it.text));
          return (
            <li key={i} className="flex items-start gap-3">
              {done ? (
                <span aria-hidden="true" className="mt-0.5 w-4 shrink-0 text-center text-good-strong">✓</span>
              ) : (
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 shrink-0"
                  checked={picked[i]}
                  disabled={!card.can_keep || saving}
                  aria-label={`Keep: ${it.text}`}
                  onChange={(e) => setPicked((p) => p.map((x, j) => (j === i ? e.target.checked : x)))}
                />
              )}
              <div className="min-w-0">
                <p className="text-sm text-fg [overflow-wrap:anywhere]"><InlineCode text={it.text} /></p>
                <div className="mt-1">
                  <ScopeChips repos={it.repos} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {!allKept && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {card.can_keep ? (
            <button type="button" className={smallPrimaryButton} disabled={saving || chosen.length === 0} onClick={keep} data-testid="stated-rules-keep">
              {saving ? "Keeping…" : `Keep ${chosen.length} ${chosen.length === 1 ? "rule" : "rules"}`}
            </button>
          ) : (
            <p className="text-sm text-fg-muted">An admin, or a role that can edit agent settings, can keep them.</p>
          )}
          <Link href="/settings/instructions#team-rules" className={`text-sm text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}>
            See every rule
          </Link>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-bad-strong">
          {problem}
        </p>
      )}
    </div>
  );
}

/**
 * Rules proposed from people's review comments on CoderHelm's pull
 * requests, each kept with one click or marked not a rule. `runId` shows
 * only the run's own.
 */
export function RuleProposals({ runId, title = "Rules from review comments" }: { runId?: string; title?: string }) {
  const { toast } = useToast();
  const { ready, can } = useCan();
  const [rules, setRules] = useState<TeamRule[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .listTeamRules()
      .then((r) => setRules(r.rules))
      .catch(() => setRules([]));
  }, []);
  useEffect(load, [load]);

  const proposed = useMemo(
    () => (rules ?? []).filter((r) => r.status === "proposed" && (!runId || r.source.run_id === runId)),
    [rules, runId],
  );
  if (!ready || proposed.length === 0) return null;
  const mayKeep = can("agent_settings");

  const act = async (r: TeamRule, keep: boolean) => {
    setBusy(r.id);
    try {
      if (keep) await api.updateTeamRule(r.id, { status: "kept" });
      else await api.removeTeamRule(r.id);
      setRules((all) => (all ?? []).filter((x) => x.id !== r.id || keep).map((x) => (x.id === r.id ? { ...x, status: "kept" as const } : x)));
      toast(keep ? "Kept as a team rule" : "Not kept");
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn't save. Try again.", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-lg border border-line bg-surface p-4" data-testid="rule-proposals" aria-label={title}>
      <h2 className="text-sm font-semibold text-fg">{title}</h2>
      <p className="mt-1 text-sm text-fg-muted">
        Said in a review as a general rule. Kept rules are followed by the planner, coder and reviewer in the repositories shown.
      </p>
      <ul className="mt-3 divide-y divide-line">
        {proposed.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <p className="text-sm text-fg [overflow-wrap:anywhere]"><InlineCode text={r.text} /></p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                <SourceLink rule={r}>{sourceLine(r)}</SourceLink>
                <ScopeChips repos={r.repos} />
              </p>
            </div>
            {mayKeep && (
              <div className="flex shrink-0 gap-2">
                <button type="button" className={smallPrimaryButton} disabled={busy === r.id} onClick={() => act(r, true)} data-testid="rule-keep">
                  Keep as a rule
                </button>
                <button type="button" className={smallSecondaryButton} disabled={busy === r.id} onClick={() => act(r, false)}>
                  Not a rule
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Settings > Instructions: every rule people stated, with who stated it
 * where (and the link back), where it holds, and a way to edit or remove
 * it. `repo` narrows to the team-wide rules and that repository's.
 */
export function TeamRulesSection({ repos, repo }: { repos: string[]; repo?: string }) {
  const { toast } = useToast();
  const { can } = useCan();
  const mayEdit = can("agent_settings");
  const [rules, setRules] = useState<TeamRule[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ text: string; repos: string[] }>({ text: "", repos: [] });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .listTeamRules()
      .then((r) => live && setRules(r.rules.filter((x) => x.status === "kept")))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const shown = (rules ?? []).filter((r) => !repo || r.repos.length === 0 || r.repos.includes(repo));

  const save = async (r: TeamRule) => {
    setBusy(true);
    try {
      const { rule } = await api.updateTeamRule(r.id, draft);
      setRules((all) => (all ?? []).map((x) => (x.id === r.id ? rule : x)));
      setEditing(null);
      toast("Rule saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "The rule wasn't saved. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (r: TeamRule) => {
    setBusy(true);
    try {
      await api.removeTeamRule(r.id);
      setRules((all) => (all ?? []).filter((x) => x.id !== r.id));
      toast("Rule removed");
    } catch (e) {
      toast(e instanceof Error ? e.message : "The rule wasn't removed. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="team-rules" className="space-y-3" data-testid="team-rules" aria-labelledby="team-rules-title">
      <div>
        <h2 id="team-rules-title" className="text-base font-semibold text-fg">
          Rules people stated{rules && rules.length > 0 ? ` (${shown.length})` : ""}
        </h2>
        <p className="mt-1 text-sm text-fg-muted">
          Kept from Chat, from a connected app, or from a review comment on CoderHelm&apos;s pull requests. Agents read each one with the instructions of the repositories it holds in.
        </p>
      </div>
      {failed ? (
        <p className="text-sm text-fg-muted">The rules couldn&apos;t load. Reload the page to try again.</p>
      ) : rules === null ? null : shown.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-fg-muted">
          No rules yet. Tell CoderHelm one in Chat (&ldquo;from now on, always &hellip;&rdquo;, or paste a list) and keep it with one click.
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid="team-rules-list">
          {shown.map((r) =>
            editing === r.id ? (
              <li key={r.id} className="space-y-3 p-4">
                <label className="block text-sm font-medium text-fg" htmlFor={`rule-${r.id}`}>
                  Rule
                </label>
                <textarea
                  id={`rule-${r.id}`}
                  className="w-full rounded-md border border-line bg-canvas p-2 text-sm text-fg"
                  rows={3}
                  value={draft.text}
                  onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
                />
                <fieldset>
                  <legend className="text-sm font-medium text-fg">Holds in</legend>
                  <p className="text-xs text-fg-muted">None picked: every repository.</p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                    {repos.map((name) => (
                      <label key={name} className="inline-flex items-center gap-2 text-sm text-fg">
                        <input
                          type="checkbox"
                          checked={draft.repos.includes(name)}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, repos: e.target.checked ? [...d.repos, name] : d.repos.filter((x) => x !== name) }))
                          }
                        />
                        {name}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="flex gap-2">
                  <button type="button" className={smallPrimaryButton} disabled={busy || !draft.text.trim()} onClick={() => save(r)}>
                    Save
                  </button>
                  <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </li>
            ) : (
              <li key={r.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-sm text-fg [overflow-wrap:anywhere]"><InlineCode text={r.text} /></p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                    <ScopeChips repos={r.repos} />
                    <SourceLink rule={r}>{sourceLine(r)}</SourceLink>
                  </p>
                </div>
                {mayEdit && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      className={smallSecondaryButton}
                      disabled={busy}
                      onClick={() => {
                        setDraft({ text: r.text, repos: r.repos });
                        setEditing(r.id);
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" className={smallSecondaryButton} disabled={busy} onClick={() => remove(r)} aria-label={`Remove: ${r.text}`}>
                      Remove
                    </button>
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
