"use client";

// The App map's Settings tab (admins): how often pushes rebuild the map, what
// a rebuild cost this week and how often one ran, and the map's daily limit,
// which is set with every other daily limit on the Token limit page.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type AppMapSettings } from "@/lib/api";
import { tokenShort } from "@/lib/token-count";
import { clockTime } from "@/lib/app-map-build";
import { Callout } from "@/components/callout";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { SaveBar, SettingsRow, SettingsSection, useDirtyForm } from "@/components/settings";
import { useToast } from "@/components/toast";
import { focusRing, inputClass, linkButton } from "@/components/ui";

type Draft = { quiet_minutes: string; every_hours: string };

const whole = (v: string, lo: number, hi: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : NaN;
};

/** "Today at 3:40 PM", "Dec 9, 3:40 PM". */
function when(unixSecs: number): string {
  const d = new Date(unixSecs * 1000);
  const today = new Date().toDateString() === d.toDateString();
  return today ? `Today at ${clockTime(unixSecs)}` : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const STATE: Record<string, string> = { ready: "Built", failed: "Stopped", held: "Held by a daily limit" };

/** "40%", "under 1%", "100%": how much of today's limit is used, without the amounts (those are on Settings, Budget). */
function limitShare(spent: number, limit: number): string {
  if (limit <= 0) return "All";
  const p = (spent / limit) * 100;
  if (spent > 0 && p < 1) return "Under 1%";
  return `${Math.min(100, Math.round(p))}%`;
}

export function SettingsTab({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<AppMapSettings | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useDirtyForm<Draft>({ quiet_minutes: "", every_hours: "" }, { disabled: !data || !canEdit });
  const { reset } = form;
  const { toast } = useToast();

  const take = useCallback(
    (d: AppMapSettings) => {
      setData(d);
      reset({ quiet_minutes: String(d.rebuilds.quiet_minutes), every_hours: String(d.rebuilds.every_hours) });
    },
    [reset],
  );
  const load = useCallback(() => {
    setError("");
    api
      .getAppMapSettings()
      .then(take)
      .catch((e) => setError(e instanceof Error ? e.message : "The request failed."));
  }, [take]);
  useEffect(load, [load]);

  if (error) {
    return (
      <div className="mt-6">
        <Problem title="Couldn't load the App map's settings" onRetry={load} details={error}>
          Nothing has changed. Check your connection and try again.
        </Problem>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading the App map's settings">
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }

  const quiet = whole(form.values.quiet_minutes, 5, 1440);
  const every = whole(form.values.every_hours, 1, 168);
  const invalid = Number.isNaN(quiet) || Number.isNaN(every);
  const save = async () => {
    if (invalid) return;
    setSaving(true);
    setProblem(null);
    try {
      take(await api.updateAppMapSettings({ quiet_minutes: quiet, every_hours: every }));
      toast("App map settings saved");
    } catch (e) {
      setProblem(e instanceof ApiError && e.message ? `Not saved: ${e.message}` : "Not saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };
  const limit = data.daily_limit;
  const week = data.week;
  return (
    <div className="mt-6 max-w-3xl space-y-8" data-testid="app-map-settings">
      {data.held && (
        <Callout
          variant="warning"
          title={data.held_kind === "month" ? "Paused: your team reached its new tokens limit this month" : `Paused until ${clockTime(data.held_until)} by a daily limit`}
        >
          <p data-testid="app-map-settings-held">
            {data.held}
            {data.held_kind === "month" && (
              <>
                {" "}
                The map updates by itself when the limit resets or is raised.{" "}
                <Link href="/settings/budget" className={linkButton}>
                  Raise the limit
                </Link>
              </>
            )}
          </p>
        </Callout>
      )}

      <section aria-labelledby="rebuild-cost-heading" className="rounded-lg border border-line bg-surface p-4" data-testid="app-map-rebuild-cost">
        <h2 id="rebuild-cost-heading" className="text-sm font-semibold text-fg">
          What rebuilds use
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-fg-muted">Rebuilds in the last 7 days</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-fg" data-testid="app-map-week-builds">
              {week.builds}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-fg-muted">One rebuild, on average</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-fg" data-testid="app-map-each">
              {week.each_tokens > 0 ? `${tokenShort(week.each_tokens)} tokens` : "Not known yet"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-fg-muted">All rebuilds, 7 days</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-fg" data-testid="app-map-week-total">
              {`${tokenShort(week.total_tokens)} tokens`}
            </dd>
          </div>
        </dl>
        {data.recent.length > 0 && (
          <ul className="mt-4 divide-y divide-line border-t border-line text-sm" aria-label="Recent rebuilds">
            {data.recent.map((r) => (
              <li key={`${r.started}-${r.ended}`} className="flex items-center justify-between gap-3 py-2">
                <span className="text-fg-secondary">{when(r.ended)}</span>
                <span className="text-fg-muted">{STATE[r.state] ?? r.state}</span>
                <span className="min-w-16 text-right tabular-nums text-fg">{r.tokens > 0 ? tokenShort(r.tokens) : "Not counted"}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-fg-muted">The journeys are traced apart, within their own small daily budget, after a rebuild.</p>
      </section>

      <SettingsSection
        id="rebuilds"
        title="When pushes rebuild the map"
        description="Merges that land close together are one rebuild: it waits until the default branches have been quiet for a while, and starts at most once every few hours while merges keep landing. Only repositories whose default branch moved are worked on again."
      >
        {(
          [
            { key: "quiet_minutes", label: "Quiet spell", unit: "minutes", lo: 5, hi: 1440, value: quiet, help: `A rebuild starts once no push has landed for this long. The default is ${data.defaults.quiet_minutes} minutes.` },
            { key: "every_hours", label: "At most every", unit: "hours", lo: 1, hi: 168, value: every, help: `Never two rebuilds closer than this, and pushes that never stop are built once this long has passed. The default is ${data.defaults.every_hours} hours.` },
          ] as const
        ).map((row) => {
          const bad = Number.isNaN(row.value);
          return (
            <SettingsRow
              key={row.key}
              label={row.label}
              unsaved={form.isDirty(row.key)}
              controlClassName="sm:w-48"
              help={row.help}
              control={(ids) => (
                <div>
                  <div className="relative">
                    <input
                      id={ids.inputId}
                      type="number"
                      inputMode="numeric"
                      min={row.lo}
                      max={row.hi}
                      step="1"
                      disabled={!canEdit}
                      aria-invalid={bad || undefined}
                      aria-describedby={[bad ? `${row.key}-error` : "", ids.helpId ?? ""].filter(Boolean).join(" ") || undefined}
                      value={form.values[row.key]}
                      onChange={(e) => form.set(row.key, e.target.value)}
                      className={`${inputClass} pr-20`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">{row.unit}</span>
                  </div>
                  {bad && (
                    <p id={`${row.key}-error`} role="alert" className="mt-1.5 text-sm text-bad">
                      A whole number from {row.lo} to {row.hi}.
                    </p>
                  )}
                </div>
              )}
            />
          );
        })}
      </SettingsSection>

      <section aria-labelledby="map-limit-heading" className="rounded-lg border border-line bg-surface p-4" data-testid="app-map-daily-limit">
        <h2 id="map-limit-heading" className="text-sm font-semibold text-fg">
          Daily limit
        </h2>
        {limit ? (
          <p className="mt-1 text-sm text-fg-secondary">
            {limit.off
              ? "The App map's automatic work is turned off."
              : `${limitShare(limit.spent_usd, limit.usd)} of today's limit used, ${limit.set_usd != null ? "a limit your team set" : "the default limit"}. At the limit the map stops before its next model call and goes on by itself when the day turns.`}
          </p>
        ) : (
          <p className="mt-1 text-sm text-fg-muted">Today&apos;s use couldn&apos;t be read just now.</p>
        )}
        <p className="mt-2 text-sm">
          <Link href={data.limits_href} className={`rounded-sm text-fg-secondary underline underline-offset-4 hover:text-fg ${focusRing}`}>
            See it in dollars and set it on Settings, Budget
          </Link>
        </p>
      </section>

      {canEdit && (
        <SaveBar
          count={form.count}
          onSave={save}
          onDiscard={() => {
            form.discard();
            setProblem(null);
          }}
          saving={saving}
          problem={invalid ? "Fix the numbers marked in red first." : problem}
        />
      )}
    </div>
  );
}
