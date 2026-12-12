"use client";

import { ANY_CHANGE, can } from "@/lib/capabilities";
import { useCallback, useEffect, useState } from "react";
import { api, type BudgetInfo, type RunLimitsInput, type TokenLimitKind, type TokenLimitsInput, type UsageInfo } from "@/lib/api";
import { useToast } from "@/components/toast";
import { RoleGuard } from "@/components/role-guard";
import { Callout } from "@/components/callout";
import { StatusPill } from "@/components/status-pill";
import { Skeleton } from "@/components/skeleton";
import { Problem } from "@/components/problem";
import { Disclosure } from "@/components/disclosure";
import { TokenMeters } from "@/components/token-meters";
import { WhereTokensWent } from "@/components/where-tokens-went";
import { DailyLimitsSection } from "@/components/daily-limits";
import { SaveBar, SettingsRow, SettingsSection, useDirtyForm } from "@/components/settings";
import { inputClass } from "@/components/ui";
import { cacheHitRate, featureLabel, formatTokens, LIMIT_HELP, LIMIT_LABELS, limitsTone, USAGE_CHANGED, usageBreakdown, usageLimits, usageParts, usageTotal } from "@/lib/usage";
import { plural } from "@/lib/stale";
import { Page, PageHeader } from "@/components/page";

// Who may change the limits. The gateway checks the same role on save.

/** The three limits a team sets, the body field each saves to, and its input id. */
type SetKind = Exclude<TokenLimitKind, "all_tokens">;
const LIMITS: { kind: SetKind; field: keyof TokenLimitsInput; id: string }[] = [
  { kind: "new_tokens", field: "max_new_tokens", id: "limit-new-tokens" },
  { kind: "cache_read", field: "max_cache_read_tokens", id: "limit-cache-read" },
  { kind: "cache_write", field: "max_cache_write_tokens", id: "limit-cache-write" },
];

const FIELD_LABELS: Record<SetKind, string> = {
  new_tokens: "New tokens (input + output)",
  cache_read: "Cache read tokens",
  cache_write: "Cache write tokens",
};

/** The limits on a single run, with what the gateway uses for a team that set none. */
type RunKind = "run" | "run_day" | "stale_pr";
const RUN_LIMITS: { kind: RunKind; field: keyof RunLimitsInput; label: string; unit: string; per: number; standard: number; step: string; help: string }[] = [
  { kind: "run", field: "max_run_tokens", label: "One run, in all", unit: "M tokens", per: 1_000_000, standard: 4_000_000, step: "0.5", help: "New input and output across every round and resume. At the limit the run stops and waits for a person to press Retry." },
  { kind: "run_day", field: "max_run_day_tokens", label: "One run, in a day", unit: "M tokens", per: 1_000_000, standard: 2_000_000, step: "0.5", help: "The same tokens in one UTC day, so a run that loops stops the same day." },
  { kind: "stale_pr", field: "stale_pr_days", label: "Quiet pull requests", unit: "days", per: 1, standard: 14, step: "1", help: "With no word from a person for this long, CoderHelm starts no new work on a pull request by itself. A comment or Retry starts it again." },
];

const amount = (l: (typeof RUN_LIMITS)[number], n: number) => (l.per === 1 ? plural(n, "day") : `${formatTokens(n)} tokens`);

type Drafts = Record<SetKind | RunKind, string>;
const EMPTY: Drafts = { new_tokens: "", cache_read: "", cache_write: "", run: "", run_day: "", stale_pr: "" };

export default function TokenLimitPageGuarded() {
  return (
    <RoleGuard need={ANY_CHANGE}>
      <TokenLimitPage />
    </RoleGuard>
  );
}

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; usage: UsageInfo; budget: BudgetInfo | null; canEdit: boolean };

/** Millions of tokens as typed, from a limit in tokens ("" = no limit). */
function draftsFrom(usage: UsageInfo, budget: BudgetInfo | null): Drafts {
  const limits = usageLimits(usage);
  const of = (kind: SetKind) => {
    const max = limits.find((l) => l.kind === kind)?.max ?? 0;
    return max > 0 ? String(max / 1_000_000) : "";
  };
  const run = Object.fromEntries(RUN_LIMITS.map((l) => [l.kind, budget?.[l.field] ? String(budget[l.field]! / l.per) : ""])) as Record<RunKind, string>;
  return { new_tokens: of("new_tokens"), cache_read: of("cache_read"), cache_write: of("cache_write"), ...run };
}

/** A limit on a single run as typed: null = the default, NaN = not an amount over 0. */
function parseRunDraft(v: string, per: number): number | null {
  if (v.trim() === "") return null;
  const n = Math.round(Number(v) * per);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/** A typed value in tokens: null = no limit, NaN = not a number of 0 or more. */
function parseDraft(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return NaN;
  const tokens = Math.round(n * 1_000_000);
  return tokens > 0 ? tokens : null;
}

function TokenLimitPage() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { toast } = useToast();
  // Every limit as typed, against what is saved: one save bar, a mark
  // on each changed limit, and a warning before leaving with changes.
  const form = useDirtyForm<Drafts>(EMPTY, { disabled: load.state !== "ready" });
  const drafts = form.values;
  const { reset } = form;

  const fetchAll = useCallback(() => {
    setLoad({ state: "loading" });
    // Usage carries the monthly limits too.
    // The limits on a single run are read apart: without them the rest still shows.
    Promise.all([api.getUsage(), api.me(), api.getBudget().catch(() => null)])
      .then(([usage, me, b]) => {
        const budget = b?.max_run_tokens ? b : null;
        setLoad({ state: "ready", usage, budget, canEdit: can(me, "budget") });
        reset(draftsFrom(usage, budget));
      })
      .catch(() => setLoad({ state: "error" }));
  }, [reset]);

  useEffect(fetchAll, [fetchAll]);

  const parsed = Object.fromEntries(LIMITS.map((l) => [l.kind, parseDraft(drafts[l.kind])])) as Record<SetKind, number | null>;
  const parsedRun = Object.fromEntries(RUN_LIMITS.map((l) => [l.kind, parseRunDraft(drafts[l.kind], l.per)])) as Record<RunKind, number | null>;
  const invalid = LIMITS.some((l) => Number.isNaN(parsed[l.kind])) || RUN_LIMITS.some((l) => Number.isNaN(parsedRun[l.kind]));
  // An old single limit that counts every kind of token: saving replaces it.
  const allTokens = load.state === "ready" ? usageLimits(load.usage).find((l) => l.kind === "all_tokens") : undefined;

  const handleSave = async () => {
    if (load.state !== "ready" || invalid) return;
    setSaving(true);
    setProblem(null);
    // The monthly limits go together, and only when one changed: saving them
    // replaces a team's old single limit.
    const monthly = LIMITS.some((l) => form.isDirty(l.kind));
    const months: TokenLimitsInput = {
      max_new_tokens: parsed.new_tokens,
      max_cache_read_tokens: parsed.cache_read,
      max_cache_write_tokens: parsed.cache_write,
    };
    const run: RunLimitsInput = Object.fromEntries(RUN_LIMITS.filter((l) => form.isDirty(l.kind)).map((l) => [l.field, parsedRun[l.kind]]));
    const body = monthly ? { ...months, ...run } : run;
    try {
      await api.updateBudget(body);
      // Re-read so the meters show each limit against what it counts.
      const [usage, budget] = await Promise.all([api.getUsage().catch(() => null), load.budget && api.getBudget().catch(() => null)]);
      if (usage && (budget || !load.budget)) {
        setLoad({ ...load, usage, budget });
        reset(draftsFrom(usage, budget));
      } else {
        reset(drafts);
      }
      window.dispatchEvent(new Event(USAGE_CHANGED));
      const set = LIMITS.filter((l) => parsed[l.kind] != null).length;
      toast(!monthly ? "Run limits saved" : set > 0 ? `Token limits saved: ${set} of 3 set` : "Token limits removed");
    } catch (e) {
      setProblem(e instanceof Error && e.message ? `The limits weren't saved: ${e.message}` : "The limits weren't saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page>
      <div className="mb-6">
        <PageHeader
          title="Token limits"
          lead="Daily limits on each feature's automatic work and on the whole team's, and monthly caps on the tokens your team uses. Work that reaches a daily limit pauses until the day turns; when a monthly limit is reached, new runs pause until the next month starts."
        />
      </div>

      {load.state === "loading" && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading token limit">
          <Skeleton className="h-28 w-full rounded-lg" />
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      )}

      {load.state === "error" && (
        <Problem title="Couldn't load the token limits" onRetry={fetchAll}>
          Nothing has changed. Check your connection and try again.
        </Problem>
      )}

      {load.state === "ready" && (
        <div className="max-w-3xl space-y-8">
          <UsageCard usage={load.usage} />
          <DailyLimitsSection canEdit={load.canEdit} />
          <WhereTokensWent canEdit={load.canEdit} />

          {allTokens && (
            <Callout variant="neutral" live={false} title={`Current limit: ${formatTokens(allTokens.max)} tokens of every kind`}>
              <p>Your team has one limit that counts new tokens, cache reads and cache writes together. It stays in place until you save monthly limits below, which replace it.</p>
            </Callout>
          )}
          {load.canEdit ? (
            <form
              className="space-y-8"
              onSubmit={(e) => {
                e.preventDefault();
                handleSave();
              }}
            >
              <SettingsSection id="limits" title="Monthly limits" description="Each limit is checked on its own. Leave one empty for no limit of that kind.">
                {LIMITS.map((l) => {
                  const v = parsed[l.kind];
                  const bad = Number.isNaN(v);
                  return (
                    <SettingsRow
                      key={l.kind}
                      label={FIELD_LABELS[l.kind]}
                      unsaved={form.isDirty(l.kind)}
                      controlClassName="sm:w-48"
                      help={
                        <>
                          {LIMIT_HELP[l.kind]} {v != null && !bad ? `Runs pause after ${formatTokens(v)} in a month.` : "Empty means no limit."}
                        </>
                      }
                      control={(ids) => (
                        <div>
                          <div className="relative">
                            <input
                              id={ids.inputId}
                              aria-describedby={[bad ? `${l.id}-error` : "", ids.helpId ?? ""].filter(Boolean).join(" ") || undefined}
                              aria-invalid={bad || undefined}
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.5"
                              placeholder="No limit"
                              value={drafts[l.kind]}
                              onChange={(e) => form.set(l.kind, e.target.value)}
                              className={`${inputClass} pr-20`}
                            />
                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">M tokens</span>
                          </div>
                          {bad && (
                            <p id={`${l.id}-error`} role="alert" className="mt-1.5 text-sm text-bad">
                              Enter a number of 0 or more.
                            </p>
                          )}
                        </div>
                      )}
                    />
                  );
                })}
              </SettingsSection>
              {load.budget && (
                <SettingsSection id="run-limits" title="Limits on one run" description="So one run can't use up a month in a night. Leave one empty for the default.">
                  {RUN_LIMITS.map((l) => {
                    const bad = Number.isNaN(parsedRun[l.kind]);
                    return (
                      <SettingsRow
                        key={l.kind}
                        label={l.label}
                        unsaved={form.isDirty(l.kind)}
                        controlClassName="sm:w-48"
                        help={`${l.help} The default is ${amount(l, l.standard)}.`}
                        control={(ids) => (
                          <div>
                            <div className="relative">
                              <input
                                id={ids.inputId}
                                aria-describedby={[bad ? `limit-${l.kind}-error` : "", ids.helpId ?? ""].filter(Boolean).join(" ") || undefined}
                                aria-invalid={bad || undefined}
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step={l.step}
                                placeholder={String(l.standard / l.per)}
                                value={drafts[l.kind]}
                                onChange={(e) => form.set(l.kind, e.target.value)}
                                className={`${inputClass} pr-20`}
                              />
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">{l.unit}</span>
                            </div>
                            {bad && (
                              <p id={`limit-${l.kind}-error`} role="alert" className="mt-1.5 text-sm text-bad">
                                Enter a number over 0, or leave it empty.
                              </p>
                            )}
                          </div>
                        )}
                      />
                    );
                  })}
                </SettingsSection>
              )}
              {/* Enter in a limit saves, as in any form. */}
              <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">
                Save
              </button>
              <SaveBar
                count={form.count}
                onSave={handleSave}
                onDiscard={() => {
                  form.discard();
                  setProblem(null);
                }}
                saving={saving}
                problem={invalid ? "Fix the limits marked in red first." : problem}
              />
            </form>
          ) : (
            <SettingsSection id="limits" title="Monthly limits" description="Only admins and the owner can change the limits.">
              <dl className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3" aria-label="Monthly limits">
                {LIMITS.map((l) => {
                  const max = usageLimits(load.usage).find((u) => u.kind === l.kind)?.max ?? 0;
                  return (
                    <div key={l.kind} data-testid={`limit-${l.kind}`}>
                      <dt className="text-sm text-fg-muted">{LIMIT_LABELS[l.kind]}</dt>
                      <dd className="mt-0.5 text-lg font-semibold text-fg">{max > 0 ? `${formatTokens(max)} a month` : "No limit"}</dd>
                    </div>
                  );
                })}
              </dl>
            </SettingsSection>
          )}
          {!load.canEdit && load.budget && (
            <SettingsSection id="run-limits" title="Limits on one run" description="So one run can't use up a month in a night.">
              <dl className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3" aria-label="Limits on one run">
                {RUN_LIMITS.map((l) => (
                  <div key={l.kind} data-testid={`limit-${l.kind}`}>
                    <dt className="text-sm text-fg-muted">{l.label}</dt>
                    <dd className="mt-0.5 text-lg font-semibold text-fg">{amount(l, load.budget?.[l.field] ?? l.standard)}</dd>
                  </div>
                ))}
              </dl>
            </SettingsSection>
          )}
        </div>
      )}
    </Page>
  );
}

function UsageCard({ usage }: { usage: UsageInfo }) {
  const limits = usageLimits(usage);
  // All four parts: new input, read from cache, written to cache, output.
  const used = usageTotal(usage);
  const parts = usageParts(usage);
  const hitRate = Math.round(cacheHitRate(usage) * 100);
  const features = (usage.features ?? []).filter((f) => f.total_tokens > 0);
  const tone = limitsTone(limits);
  const month = new Date(`${usage.month}-01T00:00:00Z`).toLocaleString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <section aria-labelledby="usage-heading" className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="usage-heading" className="text-sm font-semibold text-fg">Used in {month}</h2>
        {limits.length > 0 && (
          <StatusPill tone={tone}>{tone === "error" ? "Limit reached" : tone === "warning" ? "Near a limit" : "Under the limits"}</StatusPill>
        )}
      </div>
      <p className="mt-2 text-2xl font-semibold text-fg">
        {formatTokens(used)}
        <span className="text-sm font-normal text-fg-muted"> {limits.length > 0 ? "tokens in all" : "tokens, no limit set"}</span>
      </p>
      {limits.length > 0 && (
        <div className="mt-3">
          <TokenMeters limits={limits} testId="usage-limits" />
        </div>
      )}
      <p className="mt-2 text-sm text-fg-muted">
        {usage.total_runs.toLocaleString()} {usage.total_runs === 1 ? "run" : "runs"} this month
      </p>

      <div className="mt-4">
      <Disclosure summary="Details">
      <dl aria-label="Tokens by kind" className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {parts.map((p) => (
          <div key={p.label} data-testid="usage-part">
            <dt className="text-sm text-fg-muted">{p.label}</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums text-fg" data-value={p.value}>
              {formatTokens(p.value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-fg-muted" data-testid="cache-hit-rate">
        Cache hit rate {hitRate}%: the share of input read from the cache instead of sent new or written to it.
      </p>

      {features.length > 0 && (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="text-sm font-medium text-fg">Tokens by feature</h3>
          <ul className="mt-2 space-y-1.5" aria-label="Tokens by feature">
            {features.map((f) => (
              <li key={f.feature} className="flex items-center justify-between gap-3 text-sm" title={usageBreakdown(f)}>
                <span className="text-fg-secondary">{featureLabel(f)}</span>
                <span className="tabular-nums text-fg-muted">
                  {formatTokens(f.total_tokens)}
                  <span className="text-fg-subtle"> · {used > 0 ? Math.round((f.total_tokens / used) * 100) : 0}%</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      </Disclosure>
      </div>
    </section>
  );
}
