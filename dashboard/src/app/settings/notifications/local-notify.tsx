"use client";

// Notifications for runs on your own machine: where they reach you (each
// channel's last delivery, a failure's reason, "Send a test"), which moments
// go where, quiet hours in your time zone, and the daily digest. Shown when
// the server answers. A notification never approves anything; every one
// opens the signed-in page. Phone (Web Push) is offered when the install can
// send it; Slack messages are not sent, so they are not offered.

import { useCallback, useEffect, useRef, useState } from "react";
import { Pill } from "@/components/local/parts";
import { Select } from "@/components/select";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { localApi, type Channel, type ChannelHealth, type LocalNotify, type Moment } from "@/lib/local-runs";
import { pushApi, turnOnPush } from "@/lib/push";

const MOMENTS: { key: Moment; label: string; urgent?: boolean; only?: Channel[] }[] = [
  { key: "plan_ready", label: "Plan ready for you", urgent: true },
  { key: "needs_answer", label: "Needs your answer", urgent: true },
  { key: "ask_start", label: "Ask before starting on my machine", urgent: true, only: ["desktop"] },
  { key: "started", label: "Started on my machine" },
  { key: "pr_ready", label: "Pull request ready" },
  { key: "review_findings", label: "Review findings on my PR" },
  { key: "ci_failed", label: "CI failed on my PR" },
  { key: "fixed", label: "A fix pushed to my PR" },
  { key: "machine_off", label: "My machine is off and work is waiting", urgent: true },
  { key: "limit", label: "Claude plan limit hit", urgent: true },
  { key: "moved_to_cloud", label: "Moved to the cloud" },
  { key: "failed", label: "Stopped or refused" },
];

const CHANNELS: { key: Channel; label: string }[] = [
  { key: "desktop", label: "Desktop" },
  { key: "push", label: "Phone" },
  { key: "email", label: "Email" },
  { key: "digest", label: "Digest" },
];

const HOURS = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, "0");
  const v = `${h}:${i % 2 ? "30" : "00"}`;
  return { value: v, label: v };
});

function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function zones(current: string): { value: string; label: string }[] {
  let all: string[] = [];
  try {
    all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    all = [];
  }
  if (!all.includes("UTC")) all = ["UTC", ...all];
  if (current && !all.includes(current)) all = [current, ...all];
  return all.map((z) => ({ value: z, label: z }));
}

/** "09:02" today, "yesterday", or the date. */
function when(at?: string): string {
  if (!at) return "";
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  if (d.toDateString() === now.toDateString()) return `at ${time}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

const CHANNEL_NAME: Record<ChannelHealth["channel"], string> = { desktop: "Desktop", push: "Phone", email: "Email" };

function HealthRow({ h, onTest, testing, onTurnOn }: { h: ChannelHealth; onTest: () => void; testing: boolean; onTurnOn?: () => void }) {
  const failedLast = h.state === "failed";
  const detail = failedLast
    ? h.last_fail_reason ?? ""
    : h.state === "delivered"
      ? `${h.last_ok_what ?? ""} ${when(h.last_ok_at)}`.trim()
      : "Nothing sent yet";
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 py-2.5" data-testid={`notify-health-${h.channel}`}>
      <span className="w-24 shrink-0 text-sm font-medium text-fg">{CHANNEL_NAME[h.channel]}</span>
      <span className="min-w-0 flex-1 basis-40 truncate text-sm text-fg-secondary">{h.target || "Not set up"}</span>
      {h.state === "delivered" ? (
        <Pill tone="success" label="Delivered" />
      ) : failedLast ? (
        <Pill tone="danger" label="Failed" icon="x" />
      ) : (
        <Pill tone="muted" label="Nothing yet" />
      )}
      <span className="min-w-0 basis-56 text-xs text-fg-muted sm:w-56 sm:flex-none" title={detail}>
        {detail}
      </span>
      {onTurnOn ? (
        <button type="button" className={buttonClass("secondary", "sm")} onClick={onTurnOn} data-testid="push-turn-on">
          Turn on here
        </button>
      ) : (
        <button type="button" className={buttonClass("secondary", "sm")} disabled={testing} onClick={onTest}>
          Send a test
        </button>
      )}
    </li>
  );
}

export function LocalNotifySettings() {
  const { toast } = useToast();
  const [n, setN] = useState<LocalNotify | null>(null);
  const [health, setHealth] = useState<ChannelHealth[]>([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [push, setPush] = useState(false);
  const zoneSaved = useRef(false);

  const loadHealth = useCallback(() => {
    localApi.notifyHealth().then((h) => setHealth(h.channels ?? [])).catch(() => setHealth([]));
  }, []);
  const load = useCallback(() => {
    localApi
      .notify()
      .then(async (got) => {
        // The first visit saves the browser's time zone, so quiet hours
        // and the digest follow the person's clock, not UTC.
        if (got && !got.time_zone && !zoneSaved.current) {
          zoneSaved.current = true;
          try {
            got = await localApi.saveNotify({ ...got, time_zone: browserZone() });
          } catch {
            // Shown as the browser's zone; saved with the next change.
          }
        }
        setN(got);
      })
      .catch(() => setN(null));
    loadHealth();
    pushApi.key().then((k) => setPush(!!k.available)).catch(() => setPush(false));
  }, [loadHealth]);
  useEffect(load, [load]);

  if (!n) return null;
  const zone = n.time_zone || browserZone();

  const save = async (next: LocalNotify, what: string) => {
    const before = n;
    setN(next);
    setSaving(true);
    try {
      setN(await localApi.saveNotify({ ...next, time_zone: next.time_zone || zone }));
      toast(`${what} saved`, "success");
    } catch (e) {
      setN(before);
      if (e instanceof ApiError && (e.status === 409 || e.status === 412)) {
        toast("These settings changed somewhere else. Showing the newest now.", "error");
        load();
      } else toast("Couldn't save that. Check your connection and try again.", "error");
    } finally {
      setSaving(false);
    }
  };

  const test = async (channel: ChannelHealth["channel"]) => {
    setTesting(true);
    try {
      const r = await localApi.notifyTest(channel);
      toast(r.line, r.sent ? "success" : "error");
      window.setTimeout(loadHealth, 4000);
    } catch (e) {
      toast(e instanceof ApiError && e.status === 429 ? "A few tests were sent already. Try again in an hour." : "Couldn't send a test. Try again.", "error");
    } finally {
      setTesting(false);
    }
  };

  const channels = CHANNELS.filter((c) => c.key !== "push" || push);
  const rows: ChannelHealth[] = (push ? (["desktop", "push", "email"] as const) : (["desktop", "email"] as const)).map(
    (c) => health.find((h) => h.channel === c) ?? { channel: c, target: "", state: "none" },
  );

  return (
    <div className="space-y-10" data-testid="local-notify">
      <section aria-labelledby="where-h" className="min-w-0">
        <h2 id="where-h" className="text-sm font-semibold text-fg">Where you get them</h2>
        <p className="mt-1 max-w-prose text-sm text-fg-muted">Each channel shows its last delivery. A failed one says why.</p>
        <div className="mt-3 rounded-lg border border-line bg-surface px-4">
          <ul className="divide-y divide-line">
            {rows.map((h) => (
              <HealthRow
                key={h.channel}
                h={h}
                testing={testing}
                onTest={() => void test(h.channel)}
                onTurnOn={
                  h.channel === "push" && !h.target
                    ? () =>
                        void turnOnPush()
                          .then((s) => {
                            if (s === "on") toast("Notifications are on for this browser", "success");
                            else if (s === "add_to_home") toast("On an iPhone, add CoderHelm to your Home Screen first, then turn them on there.", "error");
                            else toast("This browser didn't allow notifications.", "error");
                            loadHealth();
                          })
                          .catch(() => toast("Couldn't turn them on. Try again in a moment.", "error"))
                    : undefined
                }
              />
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="what-h" className="min-w-0">
        <h2 id="what-h" className="text-sm font-semibold text-fg">What you get</h2>
        <p className="mt-1 max-w-prose text-sm text-fg-muted">For runs on your machine. One message per change; a click opens CoderHelm signed in, and the lock screen shows only the ticket key.</p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-fg-muted">
                <th className="py-2.5 pl-4 pr-2 text-left font-medium">Moment</th>
                {channels.map((c) => (
                  <th key={c.key} className="w-20 px-2 py-2.5 text-center font-medium sm:px-4">{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {MOMENTS.map((m) => (
                <tr key={m.key}>
                  <td className="py-2.5 pl-4 pr-2 text-fg">
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {m.label}
                      {m.urgent && <span className="rounded border border-warn-line px-1.5 text-xs text-warn">Urgent</span>}
                    </span>
                  </td>
                  {channels.map((c) => (
                    <td key={c.key} className="px-2 py-2.5 text-center sm:px-4">
                      {!m.only || m.only.includes(c.key) ? (
                        <input
                          type="checkbox"
                          aria-label={`${m.label}: ${c.label}`}
                          checked={!!n.grid[m.key]?.[c.key]}
                          disabled={saving}
                          onChange={(e) => void save({ ...n, grid: { ...n.grid, [m.key]: { ...n.grid[m.key], [c.key]: e.target.checked } } }, m.label)}
                          className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                        />
                      ) : (
                        <span className="sr-only">Not offered</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <SettingsSection id="when" title="When">
        <SettingsRow
          label="Quiet hours"
          help={`Nothing but urgent moments between these times. Urgent ones are the ones someone is blocked on. What waits goes to the digest, or comes when quiet hours end.`}
          control={(ids) => (
            <div className="flex flex-wrap items-center gap-2">
              <Switch id={ids.inputId} labelledBy={ids.labelId} checked={n.quiet.on} disabled={saving} onChange={(on) => void save({ ...n, quiet: { ...n.quiet, on } }, "Quiet hours")} />
              <Select aria-label="Quiet hours from" value={n.quiet.from} disabled={saving || !n.quiet.on} onChange={(from) => void save({ ...n, quiet: { ...n.quiet, from } }, "Quiet hours")} options={HOURS} className="w-24" />
              <Select aria-label="Quiet hours to" value={n.quiet.to} disabled={saving || !n.quiet.on} onChange={(to) => void save({ ...n, quiet: { ...n.quiet, to } }, "Quiet hours")} options={HOURS} className="w-24" />
              <Select aria-label="Time zone" value={zone} disabled={saving} onChange={(time_zone) => void save({ ...n, time_zone }, "Time zone")} options={zones(zone)} className="w-52" />
            </div>
          )}
        />
        <SettingsRow
          layout="toggle"
          label="Let urgent ones through"
          help="A plan, a question, a start to approve, a machine that's off or a paused run still reaches you in quiet hours."
          control={(ids) => (
            <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={n.quiet.urgent_through} disabled={saving || !n.quiet.on} onChange={(v) => void save({ ...n, quiet: { ...n.quiet, urgent_through: v } }, "Urgent ones")} />
          )}
        />
        <SettingsRow
          label="Daily digest"
          help="One email with everything that wasn't sent on its own. Skipped when there is nothing."
          control={(ids) => (
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label="Digest time" value={n.digest.at} disabled={saving || !n.digest.on} onChange={(at) => void save({ ...n, digest: { ...n.digest, at } }, "Digest time")} options={HOURS} className="w-24" />
              <Switch id={ids.inputId} labelledBy={ids.labelId} checked={n.digest.on} disabled={saving} onChange={(on) => void save({ ...n, digest: { ...n.digest, on } }, "Daily digest")} />
            </div>
          )}
        />
      </SettingsSection>
    </div>
  );
}
