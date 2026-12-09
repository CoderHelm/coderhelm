"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type UsageWhere, type UsageWhereFeature, type UsageWhereSubject } from "@/lib/api";
import { FEATURE_LABELS } from "@/lib/usage";
import { StatusPill } from "@/components/status-pill";
import { buttonClass } from "@/components/ui";
import { useToast } from "@/components/toast";

const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const label = (f: string) => FEATURE_LABELS[f] ?? f.replace(/_/g, " ");

type Period = "today" | "week";

/** Why a feature is shown first, in one short phrase; empty when nothing is wrong. */
function why(f: UsageWhereFeature, period: Period): string {
  if (f.unattributed) return "Spend with no feature named";
  if (f.paused) return "Paused at its daily ceiling";
  if (period === "today" && f.flagged) return `Over three times its usual day (${usd(f.usual_day_usd)})`;
  return "";
}

type Action = { feature: string; ceiling_usd: number | null } | { feature: string; resume: true };

/**
 * Where tokens went: today and the last 7 days by feature, and by the runs
 * and pull requests that spent. Anything unattributed, paused, over its usual
 * or repeated is first. Admins and owners see dollars and the ceilings; the
 * view stays out of the page when the API has nothing to say.
 */
export function WhereTokensWent({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<UsageWhere | null>(null);
  const [period, setPeriod] = useState<Period>("today");
  const [busy, setBusy] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api.getUsageWhere().then(setData).catch(() => setData(null));
  }, []);
  useEffect(load, [load]);

  if (!data || !canEdit) return null;
  const rows = period === "today" ? data.today : data.week;
  const subjects = period === "today" ? data.top_today : data.top_week;
  const needs = [
    ...(data.unattributed_week_usd > 0 ? [`${usd(data.unattributed_week_usd)} this week was spent with no feature named.`] : []),
    ...data.today.filter((f) => f.paused).map((f) => `${label(f.feature)} is paused at its daily ceiling.`),
    ...data.repeated.map((r) => `${r.subject} (${label(r.feature)}) spent on several days this week: ${usd(r.usd)}.`),
  ];

  const act = async (feature: string, body: Action, done: string) => {
    setBusy(feature);
    try {
      await api.updateUsageWatch(body);
      toast(done);
      load();
    } catch {
      toast("That wasn't saved. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const setCeiling = (f: UsageWhereFeature) => {
    const v = window.prompt(`Daily ceiling for ${label(f.feature)} in dollars (empty for the default):`, f.own_ceiling ? String(f.ceiling_usd) : "");
    if (v === null) return;
    const n = v.trim() === "" ? null : Number(v);
    if (n !== null && !(n > 0)) {
      toast("Enter a number above 0.");
      return;
    }
    void act(f.feature, { feature: f.feature, ceiling_usd: n }, n === null ? "Ceiling back to the default" : "Ceiling saved");
  };

  return (
    <section aria-labelledby="where-heading" className="rounded-lg border border-line bg-surface p-4" data-testid="where-tokens-went">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="where-heading" className="text-sm font-semibold text-fg">Where tokens went</h2>
        <div role="group" aria-label="Period" className="flex gap-1">
          {(["today", "week"] as const).map((p) => (
            <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={buttonClass(period === p ? "primary" : "secondary", "sm")}>
              {p === "today" ? "Today" : "7 days"}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm text-fg-muted">Spend by feature, with what a day usually costs and the daily ceiling that pauses a feature&apos;s automatic work. Days are UTC.</p>

      {needs.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-md border border-line p-3 text-sm text-fg" aria-label="Needs a look" data-testid="where-needs">
          {needs.map((n) => (
            <li key={n} className="break-words [overflow-wrap:anywhere]">
              {n}
            </li>
          ))}
        </ul>
      )}

      <ul className="mt-3 divide-y divide-line" aria-label="Spend by feature">
        {rows.length === 0 && <li className="py-2 text-sm text-fg-muted">Nothing spent in this period.</li>}
        {rows.map((f) => (
          <li key={f.feature} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" data-testid={`where-${f.feature}`}>
            <span className="flex items-center gap-2 text-fg-secondary">
              {label(f.feature)}
              {why(f, period) && <StatusPill tone={f.paused ? "error" : "warning"}>{why(f, period)}</StatusPill>}
            </span>
            <span className="flex flex-wrap items-center gap-3 tabular-nums text-fg-muted">
              <span>{f.calls.toLocaleString()} calls</span>
              <span className="text-fg">{usd(f.usd)}</span>
              {period === "today" && f.pausable && (
                <>
                  <span title="The daily ceiling: the feature's automatic work pauses at it until tomorrow (UTC)">
                    ceiling {usd(f.ceiling_usd)}
                    {f.own_ceiling ? "" : " (default)"}
                  </span>
                  {f.paused ? (
                    <button type="button" disabled={busy === f.feature} onClick={() => act(f.feature, { feature: f.feature, resume: true }, `${label(f.feature)} resumed for today`)} className={buttonClass("primary", "sm")}>
                      Resume today
                    </button>
                  ) : (
                    <button type="button" disabled={busy === f.feature} onClick={() => setCeiling(f)} className={buttonClass("secondary", "sm")}>
                      Set ceiling
                    </button>
                  )}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>

      {subjects.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm font-medium text-fg">Top runs and pull requests</h3>
          <ul className="mt-2 space-y-1.5" aria-label="Top spenders">
            {subjects.map((s: UsageWhereSubject) => (
              <li key={`${s.feature}-${s.subject}`} className="flex items-start justify-between gap-3 text-sm">
                <span className="min-w-0 break-words text-fg-secondary [overflow-wrap:anywhere]">
                  {s.subject} <span className="text-fg-subtle">· {label(s.feature)}</span>
                  {s.repeated && (
                    <span className="ml-2">
                      <StatusPill tone="warning">Repeated</StatusPill>
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-fg-muted">
                  {usd(s.usd)} · {s.calls.toLocaleString()} calls
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
