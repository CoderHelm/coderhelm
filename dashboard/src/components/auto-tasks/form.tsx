"use client";

// Setting up a task that starts by itself: what to do, where, and what
// starts it. It saves off; its owner turns it on.

import { useId, useState } from "react";
import { Combobox } from "@/components/combobox";
import { Field } from "@/components/field";
import { ModalCancel, SidePanel, modalActions } from "@/components/modal";
import { RepoCombobox } from "@/components/repo-combobox";
import { Select } from "@/components/select";
import { inputClass, monoInputClass, primaryButton } from "@/components/ui";
import { DAY_NAMES, cronOf, repeatOf, type Repeat } from "@/lib/auto-task-words";
import type { AutoEvent, AutoTaskDraft, AutoTrigger } from "@/lib/auto-tasks";
import { ownTimeZone, timeZones } from "@/lib/time-zones";

const KINDS: { value: AutoTrigger["kind"]; label: string }[] = [
  { value: "schedule", label: "On a schedule" },
  { value: "event", label: "When something happens" },
  { value: "webhook", label: "When your own system calls it" },
];

const EVENTS: { value: AutoEvent; label: string }[] = [
  { value: "issue_labeled", label: "A GitHub issue gets a label" },
  { value: "pr_merged", label: "A pull request is merged" },
  { value: "alert", label: "An alert fires" },
];

const FILTER: Record<AutoEvent, { label: string; helper: string }> = {
  issue_labeled: { label: "Label", helper: "The run gets the issue's title and text as background." },
  pr_merged: { label: "Only with this label", helper: "Leave empty for every merged pull request. Ones an automatic task opened never count." },
  alert: { label: "Only with these words in the title", helper: "Leave empty for every alert." },
};

export function AutoTaskForm({
  open,
  onOpenChange,
  initial,
  editing,
  repos,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: AutoTaskDraft;
  editing: boolean;
  repos: string[];
  onSave: (t: AutoTaskDraft) => Promise<void>;
}) {
  const ids = useId();
  const [t, setT] = useState(initial);
  const [perDay, setPerDay] = useState(String(initial.per_day));
  // A cron line the simple fields can't say is edited as it is.
  const [custom, setCustom] = useState(initial.trigger.kind === "schedule" && !repeatOf(initial.trigger.cron));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<AutoTaskDraft>) => {
    setT((x) => ({ ...x, ...patch }));
    setError("");
  };
  const g = t.trigger;
  const setKind = (kind: AutoTrigger["kind"]) => {
    if (kind === g.kind) return;
    setCustom(false);
    set({
      trigger:
        kind === "schedule"
          ? { kind, cron: "0 9 * * MON-FRI", timezone: ownTimeZone() }
          : kind === "event"
            ? { kind, event: "issue_labeled", repo: "", filter: "" }
            : { kind },
    });
  };
  const repeat = g.kind === "schedule" ? repeatOf(g.cron) : null;
  const setRepeat = (patch: Partial<Repeat>) => {
    if (g.kind !== "schedule") return;
    set({ trigger: { ...g, cron: cronOf({ ...(repeat ?? { every: "weekday", day: "MON", time: "09:00" }), ...patch }) } });
  };

  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      await onSave({ ...t, per_day: Number(perDay) || 0 });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "The task couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? "Edit the task" : "New automatic task"}
      description={editing ? undefined : "It runs with your permissions, and saves turned off so you can test it first."}
      testId="auto-task-form"
      dirty={!saving && (JSON.stringify(t) !== JSON.stringify(initial) || perDay !== String(initial.per_day))}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      footer={
        <div className={modalActions}>
          <ModalCancel />
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Saving" : "Save"}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field id={`${ids}-name`} label="Name">
          {(p) => <input {...p} className={inputClass} value={t.name} maxLength={80} placeholder="Weekly dependency check" autoComplete="off" onChange={(e) => set({ name: e.target.value })} />}
        </Field>
        <Field id={`${ids}-text`} label="What should CoderHelm do?">
          {(p) => (
            <textarea
              {...p}
              rows={4}
              className={`${inputClass} field-sizing-content max-h-80 min-h-24 resize-none`}
              value={t.text}
              maxLength={20000}
              onChange={(e) => set({ text: e.target.value })}
            />
          )}
        </Field>
        <Field id={`${ids}-repo`} label="Repository">
          {(p) => <RepoCombobox id={p.id} className="" repos={repos.map((name) => ({ name, role: "" }))} selected={t.repo} onSelect={(repo) => set({ repo })} testId="auto-task-repo" />}
        </Field>

        <Field id={`${ids}-kind`} label="Starts">
          {(p) => (
              <div className="flex">
                <Select id={p.id} className="w-full" value={g.kind} onChange={(v) => setKind(v)} options={KINDS} />
              </div>
            )}
        </Field>

        {g.kind === "schedule" && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={`${ids}-every`} label="Repeats">
                {(p) => (
                  <div className="flex"><Select
                    id={p.id}
                    className="w-full"
                    value={custom ? "custom" : (repeat?.every ?? "weekday")}
                    onChange={(v) => {
                      setCustom(v === "custom");
                      if (v !== "custom") setRepeat({ every: v });
                    }}
                    options={[
                      { value: "day" as const, label: "Every day" },
                      { value: "weekday" as const, label: "Every weekday" },
                      { value: "week" as const, label: "Every week" },
                      { value: "custom" as const, label: "Cron line" },
                    ]}
                  /></div>
                )}
              </Field>
              {custom ? (
                <Field id={`${ids}-cron`} label="Cron line" helper="Minute, hour, day, month, weekday.">
                  {(p) => <input {...p} className={monoInputClass} value={g.cron} autoComplete="off" spellCheck={false} onChange={(e) => set({ trigger: { ...g, cron: e.target.value } })} />}
                </Field>
              ) : (
                <Field id={`${ids}-time`} label="At">
                  {(p) => <input {...p} type="time" required className={inputClass} value={repeat?.time ?? "09:00"} onChange={(e) => e.target.value && setRepeat({ time: e.target.value })} />}
                </Field>
              )}
            </div>
            {!custom && repeat?.every === "week" && (
              <Field id={`${ids}-day`} label="On">
                {(p) => (
              <div className="flex">
                <Select id={p.id} className="w-full" value={repeat.day} onChange={(day) => setRepeat({ day })} options={DAY_NAMES} />
              </div>
            )}
              </Field>
            )}
            <Field id={`${ids}-tz`} label="Time zone">
              {(p) => (
                <Combobox
                  id={p.id}
                  label="Time zone"
                  searchPlaceholder="Find a time zone"
                  value={g.timezone}
                  groups={[{ options: timeZones(g.timezone).map((z) => ({ value: z, label: z.replace(/_/g, " ") })) }]}
                  onChange={(timezone) => set({ trigger: { ...g, timezone } })}
                />
              )}
            </Field>
          </>
        )}

        {g.kind === "event" && (
          <>
            <Field id={`${ids}-event`} label="Event">
              {(p) => (
              <div className="flex">
                <Select id={p.id} className="w-full" value={g.event} onChange={(event) => set({ trigger: { ...g, event, filter: "" } })} options={EVENTS} />
              </div>
            )}
            </Field>
            {g.event !== "alert" && (
              <Field id={`${ids}-in`} label="In">
                {(p) => (
                  <Combobox
                    id={p.id}
                    label="In"
                    searchPlaceholder="Find a repository"
                    value={g.repo || "own"}
                    groups={[{ options: [{ value: "own", label: "The task's repository" }, ...repos.map((r) => ({ value: r, label: r }))] }]}
                    onChange={(repo) => set({ trigger: { ...g, repo: repo === "own" ? "" : repo } })}
                  />
                )}
              </Field>
            )}
            <Field id={`${ids}-filter`} label={FILTER[g.event].label} helper={FILTER[g.event].helper}>
              {(p) => <input {...p} className={inputClass} value={g.filter} maxLength={100} autoComplete="off" onChange={(e) => set({ trigger: { ...g, filter: e.target.value } })} />}
            </Field>
          </>
        )}

        {g.kind === "webhook" && !editing && <p className="text-sm text-fg-muted">You get the address to call and its signing secret when you save.</p>}

        <Field id={`${ids}-max`} label="Most runs a day" helper="Up to 50. Its runs also count toward your team's token limits.">
          {(p) => <input {...p} type="number" min={1} max={50} required className={`${inputClass} sm:w-28`} value={perDay} onChange={(e) => setPerDay(e.target.value)} />}
        </Field>
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm text-fg-secondary">
            <input type="checkbox" checked={t.plan_first} onChange={(e) => set({ plan_first: e.target.checked })} />
            Show me the plan before it changes any code
          </label>
          <label className="flex items-center gap-2 text-sm text-fg-secondary">
            <input type="checkbox" checked={t.cloud} onChange={(e) => set({ cloud: e.target.checked })} />
            Always run it in CoderHelm&apos;s cloud, even when my machine is ready
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm text-bad">
            {error}
          </p>
        )}
      </div>
    </SidePanel>
  );
}
