"use client";

// Notifications for runs on your own machine: which moments reach you and
// where (Mac, phone, email, the digest), quiet hours, the daily digest, and
// what happens when your machine is closed. Shown when the server answers.
// A notification never approves anything; every one opens the signed-in page.

import { useCallback, useEffect, useState } from "react";
import { Radios } from "@/components/local/radios";
import { Select } from "@/components/select";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { useToast } from "@/components/toast";
import { focusRing } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { localApi, type Channel, type LocalNotify, type Moment } from "@/lib/local-runs";

const MOMENTS: { key: Moment; label: string }[] = [
  { key: "plan_ready", label: "Plan ready to approve" },
  { key: "needs_answer", label: "Needs your answer" },
  { key: "started", label: "Started on your machine" },
  { key: "pr_ready", label: "PR ready" },
  { key: "fixed", label: "Fixed review findings, ready to merge" },
  { key: "limit", label: "Paused: Claude plan limit reached" },
  { key: "failed", label: "Stopped or failed" },
];

const CHANNELS: { key: Channel; label: string }[] = [
  { key: "desktop", label: "Mac" },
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

export function LocalNotifySettings() {
  const { toast } = useToast();
  const [n, setN] = useState<LocalNotify | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    localApi.notify().then(setN).catch(() => setN(null));
  }, []);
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

  return (
    <div className="space-y-10" data-testid="local-notify">
      <section aria-labelledby="moments-h" className="min-w-0">
        <h2 id="moments-h" className="text-sm font-semibold text-fg">Moments</h2>
        <p className="mt-1 max-w-prose text-sm text-fg-muted">For runs on your own machine. Every notification has at most two actions and opens CoderHelm signed in; the lock screen shows only the ticket key.</p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-fg-muted">
                <th className="py-2.5 pl-4 pr-2 text-left font-medium">Moment</th>
                {CHANNELS.map((c) => (
                  <th key={c.key} className="px-2 py-2.5 text-center font-medium sm:px-4">{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {MOMENTS.map((m) => (
                <tr key={m.key}>
                  <td className="py-3 pl-4 pr-2 text-fg">{m.label}</td>
                  {CHANNELS.map((c) => (
                    <td key={c.key} className="px-2 py-3 text-center sm:px-4">
                      <input
                        type="checkbox"
                        aria-label={`${m.label}: ${c.label}`}
                        checked={!!n.grid[m.key]?.[c.key]}
                        disabled={saving}
                        onChange={(e) => void save({ ...n, grid: { ...n.grid, [m.key]: { ...n.grid[m.key], [c.key]: e.target.checked } } }, m.label)}
                        className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <SettingsSection id="quiet" title="Quiet hours and the digest">
        <SettingsRow
          label="Quiet hours"
          help={`Nothing pings you in these hours. It all waits for the morning digest. Times are ${zone}.`}
          control={(ids) => (
            <div className="flex flex-wrap items-center gap-2">
              <Switch id={ids.inputId} labelledBy={ids.labelId} checked={n.quiet.on} disabled={saving} onChange={(on) => void save({ ...n, quiet: { ...n.quiet, on } }, "Quiet hours")} />
              <Select aria-label="Quiet hours from" value={n.quiet.from} disabled={saving || !n.quiet.on} onChange={(from) => void save({ ...n, quiet: { ...n.quiet, from } }, "Quiet hours")} options={HOURS} />
              <span className="text-sm text-fg-muted">to</span>
              <Select aria-label="Quiet hours to" value={n.quiet.to} disabled={saving || !n.quiet.on} onChange={(to) => void save({ ...n, quiet: { ...n.quiet, to } }, "Quiet hours")} options={HOURS} />
            </div>
          )}
        />
        <SettingsRow
          layout="toggle"
          label="Let urgent ones through"
          help="A plan to approve, a question, or a paused run still reaches you in quiet hours."
          control={(ids) => (
            <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={n.quiet.urgent_through} disabled={saving || !n.quiet.on} onChange={(v) => void save({ ...n, quiet: { ...n.quiet, urgent_through: v } }, "Urgent ones")} />
          )}
        />
        <SettingsRow
          label="Daily digest"
          help="One email with what moved overnight and what needs you first. Skipped when there is nothing."
          control={(ids) => (
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label="Digest time" value={n.digest.at} disabled={saving || !n.digest.on} onChange={(at) => void save({ ...n, digest: { ...n.digest, at } }, "Digest time")} options={HOURS} />
              <Switch id={ids.inputId} labelledBy={ids.labelId} checked={n.digest.on} disabled={saving} onChange={(on) => void save({ ...n, digest: { ...n.digest, on } }, "Daily digest")} />
            </div>
          )}
        />
      </SettingsSection>

      <Radios
        id="closed"
        title="When my machine is closed"
        description="When a ticket is ready to start and your laptop is asleep or off."
        value={n.closed}
        onChange={(closed) => void save({ ...n, closed, hold_until: closed === "hold_until" ? n.hold_until || "09:00" : n.hold_until }, "When my machine is closed")}
        options={[
          { value: "cloud", label: "Run in the cloud", help: "Tickets keep moving while your laptop sleeps. Uses the team's token budget." },
          { value: "hold", label: "Wait for my laptop", help: `Nothing starts until it wakes. Uses your Claude plan. Your team holds a ticket for at most ${n.max_hold_hours} hours.` },
          { value: "hold_until", label: `Wait until ${n.hold_until || "09:00"}, then the cloud`, help: `If your laptop isn't back by then, the cloud takes them. Times are ${zone}.` },
        ]}
      />
      {n.closed === "hold_until" && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-fg-muted">Wait until</span>
          <Select aria-label="Wait until" value={n.hold_until || "09:00"} disabled={saving} onChange={(hold_until) => void save({ ...n, hold_until }, "Wait until")} options={HOURS} />
        </div>
      )}
    </div>
  );
}
