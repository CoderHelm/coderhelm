"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type DailyLimitFeature, type DailyLimits } from "@/lib/api";
import { usd, usdShort } from "@/lib/spend";
import { useToast } from "@/components/toast";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { StatusPill } from "@/components/status-pill";
import { SaveBar, SettingsSection, Switch, useDirtyForm } from "@/components/settings";
import { buttonClass, focusRing, inputClass } from "@/components/ui";

/** Sent when a daily limit changes here or in "Where tokens went", so each shows the other's change. */
export const DAILY_LIMITS_CHANGED = "coderhelm:daily-limits-changed";

/** The share of a limit from which its bar turns amber. */
const NEAR = 0.8;

/** What is typed: the team's limit, each feature's dollars ("" for the default) and whether it is on. */
type Draft = Record<string, string | boolean>;

const teamKey = "team";
const usdKey = (f: string) => `usd:${f}`;
const onKey = (f: string) => `on:${f}`;

function draftOf(d: DailyLimits): Draft {
  const out: Draft = { [teamKey]: d.team.usd != null ? String(d.team.usd) : "" };
  for (const f of d.features) {
    out[usdKey(f.feature)] = f.set_usd != null ? String(f.set_usd) : "";
    out[onKey(f.feature)] = !f.off;
  }
  return out;
}

/** A typed amount: null for none, NaN for one that isn't over 0. */
function amountOf(v: string | boolean | undefined): number | null {
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 100_000 ? Math.round(n * 100) / 100 : NaN;
}

/** "7:00 PM EST", when the UTC day turns, in the viewer's own zone. */
export function resetTime(iso: string | null | undefined): string {
  if (!iso) return "00:00 UTC";
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}

/** Today's use against a limit, as a thin bar. */
function Meter({ spent, limit, label }: { spent: number; limit: number | null; label: string }) {
  if (!limit) return null;
  const share = Math.min(1, spent / limit);
  const tone = share >= 1 ? "bg-bad" : share >= NEAR ? "bg-warn" : "bg-accent-solid";
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={Math.min(spent, limit)}
      aria-valuetext={`${usd(spent)} of ${usdShort(limit)}`}
      className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-control"
    >
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(share * 100, spent > 0 ? 1 : 0)}%` }} />
    </div>
  );
}

/**
 * The Token limit page's daily limits: one for the whole team's automatic
 * work, one per feature (its own or the default), a switch to turn a
 * feature's automatic work off, and today's use against each. Work a person
 * asks for in the moment is never paused, and the page says so.
 */
export function DailyLimitsSection({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<DailyLimits | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "absent">("loading");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useDirtyForm<Draft>({}, { disabled: state !== "ready" || !canEdit });
  const { reset } = form;
  const { toast } = useToast();

  const load = useCallback(
    (quiet = false) => {
      if (!quiet) setState("loading");
      api
        .getDailyLimits()
        .then((d) => {
          setData(d);
          reset(draftOf(d));
          setState("ready");
        })
        .catch((e) => setState(e instanceof ApiError && (e.status === 404 || e.status === 403) ? "absent" : "error"));
    },
    [reset],
  );
  useEffect(() => load(), [load]);
  useEffect(() => {
    const again = () => load(true);
    window.addEventListener(DAILY_LIMITS_CHANGED, again);
    return () => window.removeEventListener(DAILY_LIMITS_CHANGED, again);
  }, [load]);

  if (state === "absent") return null;
  if (state === "loading" && !data) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Loading daily limits">
        <Skeleton className="h-5 w-40 rounded-md" />
        <Skeleton className="h-48 w-full rounded-lg" />
      </div>
    );
  }
  if (state === "error" || !data) {
    return (
      <Problem compact title="Couldn't load the daily limits" onRetry={() => load()}>
        Nothing has changed. Check your connection and try again.
      </Problem>
    );
  }

  const v = form.values;
  const bad = Object.entries(v).some(([k, x]) => (k === teamKey || k.startsWith("usd:")) && Number.isNaN(amountOf(x)));
  const resets = resetTime(data.resets_at);
  const factor = data.default.factor;
  const floor = usdShort(data.default.floor_usd);

  const save = async () => {
    if (bad) return;
    setSaving(true);
    setProblem(null);
    try {
      const saved = await api.updateDailyLimits({
        team_usd: amountOf(v[teamKey]),
        features: data.features.map((f) => ({ feature: f.feature, usd: amountOf(v[usdKey(f.feature)]), off: v[onKey(f.feature)] === false })),
      });
      setData(saved);
      reset(draftOf(saved));
      window.dispatchEvent(new Event(DAILY_LIMITS_CHANGED));
      toast("Daily limits saved");
    } catch (e) {
      setProblem(e instanceof ApiError && e.message ? `The daily limits weren't saved: ${e.message}` : "The daily limits weren't saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const resume = async (feature: string, name: string) => {
    setBusy(feature);
    try {
      await api.updateUsageWatch({ feature, resume: true });
      toast(`${name} resumed for today`);
      window.dispatchEvent(new Event(DAILY_LIMITS_CHANGED));
    } catch {
      toast("That wasn't saved. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const teamLimit = amountOf(v[teamKey]);
  return (
    <div className="space-y-3" data-testid="daily-limits">
      <SettingsSection
        id="daily-limits"
        title="Daily limits"
        description={
          <>
            Automatic work that reaches its daily limit pauses for the rest of the day and starts again by itself at {resets} (midnight UTC). Admins get an email when it pauses. A feature with no limit of its own uses the default: about {factor} times its usual day, and at least {floor} a day.
          </>
        }
      >
        <TeamRow
          data={data}
          value={typeof v[teamKey] === "string" ? (v[teamKey] as string) : ""}
          limit={teamLimit != null && !Number.isNaN(teamLimit) ? teamLimit : null}
          unsaved={form.isDirty(teamKey)}
          canEdit={canEdit}
          onChange={(x) => form.set(teamKey, x)}
          resets={resets}
          busy={busy === "_team"}
          onResume={() => resume("_team", "The team's automatic work")}
        />
        <ul aria-label="Daily limit by feature" className="divide-y divide-line">
          {data.features.map((f) => (
            <FeatureRow
              key={f.feature}
              f={f}
              value={typeof v[usdKey(f.feature)] === "string" ? (v[usdKey(f.feature)] as string) : ""}
              on={v[onKey(f.feature)] !== false}
              unsaved={form.isDirty(usdKey(f.feature), onKey(f.feature))}
              canEdit={canEdit}
              onValue={(x) => form.set(usdKey(f.feature), x)}
              onSwitch={(x) => form.set(onKey(f.feature), x)}
              resets={resets}
              busy={busy === f.feature}
              onResume={() => resume(f.feature, f.label)}
            />
          ))}
        </ul>
        <div className="space-y-2 px-4 py-3 text-sm text-fg-muted" data-testid="daily-limits-exempt">
          <p>
            <span className="font-medium text-fg-secondary">Never paused:</span> {data.exempt.map((e) => e.label).join(", ")}. Work a person asks for in the moment is exempt from every daily limit, and doesn&apos;t count toward the team&apos;s.
          </p>
          <p>
            A single run has its own limits.{" "}
            <a href="#run-limits" className={`rounded-sm text-fg-secondary underline underline-offset-4 hover:text-fg ${focusRing}`}>
              Limits on one run
            </a>
          </p>
        </div>
      </SettingsSection>
      {canEdit && (
        <SaveBar
          testId="daily-limits-save"
          count={form.count}
          onSave={save}
          onDiscard={() => {
            form.discard();
            setProblem(null);
          }}
          saving={saving}
          saveLabel="Save daily limits"
          context="the daily limits"
          problem={bad ? "Fix the daily limits marked in red first." : problem}
        />
      )}
    </div>
  );
}

function DollarInput({ id, value, placeholder, disabled, invalid, label, describedBy, onChange }: { id: string; value: string; placeholder: string; disabled: boolean; invalid: boolean; label: string; describedBy?: string; onChange: (v: string) => void }) {
  return (
    <div className="relative w-full sm:w-52">
      <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">
        $
      </span>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min="0"
        step="1"
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} pl-6 pr-16`}
      />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">
        a day
      </span>
    </div>
  );
}

function Unsaved() {
  return <span className="rounded bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-accent-strong">Unsaved</span>;
}

function TeamRow({ data, value, limit, unsaved, canEdit, onChange, resets, busy, onResume }: { data: DailyLimits; value: string; limit: number | null; unsaved: boolean; canEdit: boolean; onChange: (v: string) => void; resets: string; busy: boolean; onResume: () => void }) {
  const t = data.team;
  const invalid = Number.isNaN(amountOf(value));
  return (
    <div className="px-4 py-4" data-testid="daily-limit-team">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="daily-limit-team" className="text-sm font-medium text-fg">
              Whole team
            </label>
            {unsaved && <Unsaved />}
            {t.paused && <StatusPill tone="error">Paused until {resets}</StatusPill>}
          </div>
          <p id="daily-limit-team-help" className="mt-0.5 max-w-prose text-sm text-fg-muted">
            Every feature&apos;s automatic work together. Empty means no team limit; each feature&apos;s own limit still holds.
          </p>
          <p className="mt-1.5 text-sm tabular-nums text-fg-secondary" data-testid="daily-limit-team-today">
            {usd(t.spent_usd)} of automatic work today{limit ? ` of ${usdShort(limit)}` : ""}
            {t.resumed && !t.paused ? ". Resumed for today: one more day's limit from when it was resumed" : ""}
          </p>
          <Meter spent={t.spent_usd} limit={t.usd} label="The whole team's automatic work today" />
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          <DollarInput
            id="daily-limit-team"
            value={value}
            placeholder="No limit"
            disabled={!canEdit}
            invalid={invalid}
            label="Whole team, dollars a day"
            describedBy={invalid ? "daily-limit-team-error" : "daily-limit-team-help"}
            onChange={onChange}
          />
          {invalid && (
            <p id="daily-limit-team-error" role="alert" className="text-sm text-bad">
              Enter dollars over 0, or leave it empty.
            </p>
          )}
          {t.paused && canEdit && (
            <button type="button" disabled={busy} onClick={onResume} className={buttonClass("secondary", "sm")}>
              Resume today
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function FeatureRow({
  f,
  value,
  on,
  unsaved,
  canEdit,
  onValue,
  onSwitch,
  resets,
  busy,
  onResume,
}: {
  f: DailyLimitFeature;
  value: string;
  on: boolean;
  unsaved: boolean;
  canEdit: boolean;
  onValue: (v: string) => void;
  onSwitch: (on: boolean) => void;
  resets: string;
  busy: boolean;
  onResume: () => void;
}) {
  const typed = amountOf(value);
  const invalid = Number.isNaN(typed);
  const limit = typed != null && !invalid ? typed : f.set_usd ?? f.default_usd;
  const id = `daily-limit-${f.feature}`;
  const usual = f.usual_day_usd > 0 ? `a usual day is ${usd(f.usual_day_usd)}` : "no usual day yet";
  return (
    <li className="px-4 py-3" data-testid={id}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={id} className={`text-sm font-medium ${on ? "text-fg" : "text-fg-muted"}`}>
              {f.label}
            </label>
            {unsaved && <Unsaved />}
            {!f.off && f.paused && <StatusPill tone="error">Paused until {resets}</StatusPill>}
            {f.off && <StatusPill tone="neutral">Off</StatusPill>}
          </div>
          {on ? (
            <>
              <p className="mt-1 text-sm tabular-nums text-fg-secondary" data-testid={`${id}-today`}>
                {usd(f.spent_usd)} of {usdShort(limit)} today
                <span className="text-fg-muted">
                  {" · "}
                  {value.trim() === "" ? `the default (${usual})` : "your limit"}
                </span>
              </p>
              <Meter spent={f.spent_usd} limit={limit} label={`${f.label} today`} />
              {f.resumed && !f.paused && <p className="mt-1 text-xs text-fg-muted">Resumed for today: one more day&apos;s limit from when it was resumed.</p>}
            </>
          ) : (
            <p className="mt-1 text-sm text-fg-muted">Turned off: its automatic work doesn&apos;t start until it is turned on again.</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3 sm:justify-end">
          <DollarInput
            id={id}
            value={value}
            placeholder={`${usdShort(f.default_usd).slice(1)} default`}
            disabled={!canEdit || !on}
            invalid={invalid}
            label={`${f.label}, dollars a day`}
            describedBy={invalid ? `${id}-error` : undefined}
            onChange={onValue}
          />
          <Switch checked={on} onChange={onSwitch} disabled={!canEdit} label={`${f.label} automatic work on`} testId={`${id}-switch`} />
        </div>
      </div>
      {invalid && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-bad">
          Enter dollars over 0, or leave it empty for the default.
        </p>
      )}
      {f.paused && !f.off && canEdit && (
        <div className="mt-2">
          <button type="button" disabled={busy} onClick={onResume} className={buttonClass("secondary", "sm")}>
            Resume today
          </button>
        </div>
      )}
    </li>
  );
}
