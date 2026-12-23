"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Section } from "@/components/page";
import { everyoneOn } from "@/lib/voyage-page";
import { SettingsRow, Switch } from "@/components/settings";
import { Select } from "@/components/select";
import { Modal, ModalCancel } from "@/components/modal";
import { Callout } from "@/components/callout";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import type { ConflictRule, DeletedTicket, PlanApproval, PrMode, RunWhere, Settings, Tracker, Voyage } from "@/lib/voyages";
import { RUN_WHERE_WORDS, firstName } from "./words";
import { EpicSettings, type SyncEpic } from "./epic-sync";

// The voyage's own settings (screen 11). Each change saves at once; the team's
// limits in Settings still apply on top. Model use is in tokens: the budget's
// dollars live on Settings, Budget, and only there.

const box = "min-w-0 divide-y divide-line rounded-lg border border-line bg-surface";

function Radios<T extends string>({ name, value, onChange, options, labelledBy, disabled }: { name: string; value: T; onChange: (v: T) => void; options: { value: T; label: string; help: string }[]; labelledBy: string; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="space-y-2" data-testid={`radios-${name}`}>
      {options.map((o) => (
        <label key={o.value} className="flex items-start gap-2 text-sm">
          <input type="radio" name={name} value={o.value} checked={value === o.value} disabled={disabled} onChange={() => onChange(o.value)} className={`mt-0.5 h-4 w-4 shrink-0 accent-[var(--ch-accent-solid)] ${focusRing}`} />
          <span>
            <span className="text-fg">{o.label}</span>
            <span className="block text-xs text-fg-muted">{o.help}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export function SettingsTab({
  v,
  save,
  onArchive,
  onAbandon,
  onTracker,
  onSyncEpic,
  busy = null,
}: {
  v: Voyage;
  /** Saves the whole settings; resolves false (and shows why) when refused. */
  save: (next: Settings, what: string) => Promise<boolean>;
  onArchive: () => void;
  onAbandon: () => void;
  onTracker: (t: Tracker) => Promise<boolean>;
  /** Links, unlinks or reads the voyage's Jira epic. */
  onSyncEpic?: SyncEpic;
  busy?: string | null;
}) {
  const s = v.settings;
  const can = v.can ?? [];
  const mayAutorun = can.includes("autorun");
  const editable = can.includes("edit") && !["done", "archived", "abandoned"].includes(v.state);
  const owner = firstName(v.owner_name);
  const [budget, setBudget] = useState(String(s.token_budget ?? 0));
  const [refused, setRefused] = useState<string | null>(null);
  const [trackerOpen, setTrackerOpen] = useState(false);
  useEffect(() => setBudget(String(s.token_budget ?? 0)), [s.token_budget]);

  // One save at a time: a second change made while the first is on its
  // way would be built on the settings before it and undo it.
  const set = (patch: Partial<Settings>, what: string) => (busy === "settings" ? Promise.resolve(false) : save({ ...s, ...patch }, what));
  const budgetNumber = Number(budget.replace(/[^\d]/g, ""));
  const saveBudget = async () => {
    if (!Number.isFinite(budgetNumber) || budgetNumber === (s.token_budget ?? 0)) return;
    if (!(await set({ token_budget: budgetNumber }, "Token budget"))) setBudget(String(s.token_budget ?? 0));
  };
  const tracker = s.tracker ?? {};
  const trackerName = tracker.jira && tracker.github ? "Jira and GitHub" : tracker.jira ? "Jira" : tracker.github ? "GitHub" : "";

  return (
    <div data-testid="settings-tab">
      <Section title="Running">
        <div className={box}>
          <SettingsRow
            label="Auto-run"
            layout="toggle"
            testId="set-autorun"
            help={
              mayAutorun
                ? "Start each item when its order rules are met, without anyone pressing Start."
                : "Start each item when its order rules are met. Only people with the Auto-run voyages permission can turn it on; until then each item starts when someone presses Start."
            }
            control={(ids) => (
              <Switch
                checked={!!s.auto_run}
                labelledBy={ids.labelId}
                describedBy={ids.helpId}
                disabled={!editable}
                testId="switch-autorun"
                onChange={(on) => {
                  if (on && !mayAutorun) {
                    setRefused("Auto-run needs the Auto-run voyages permission, which admins and owners have, and any role an admin gives it to. Ask one of them to turn it on, or start each item yourself.");
                    return;
                  }
                  setRefused(null);
                  void set({ auto_run: on }, on ? "Auto-run on" : "Auto-run off");
                }}
              />
            )}
          >
            {refused ? (
              <div role="alert" data-testid="autorun-refused" className="text-sm text-warn">
                {refused}
              </div>
            ) : null}
          </SettingsRow>
          <SettingsRow
            label="Who works an item"
            help={s.run_where === "cloud" ? "Always the cloud. An item a person does by hand never runs anywhere." : "Its assignee’s laptop when it’s online and they allow it, otherwise the cloud. An item a person does by hand never runs anywhere."}
            control={(ids) => (
              <Select<RunWhere>
                id={ids.inputId}
                aria-labelledby={ids.labelId}
                disabled={!editable}
                value={s.run_where ?? "assignee"}
                onChange={(w) => void set({ run_where: w }, "Who works an item")}
                options={(["assignee", "cloud", "ask"] as RunWhere[]).map((w) => ({ value: w, label: RUN_WHERE_WORDS[w] }))}
                className="w-48"
              />
            )}
          />
          <SettingsRow
            label="At most at once"
            help="Across the cloud and laptops. The team’s own limits still apply."
            control={(ids) => (
              <Select
                id={ids.inputId}
                aria-labelledby={ids.labelId}
                disabled={!editable}
                value={String(s.parallel ?? 3)}
                onChange={(n) => void set({ parallel: Number(n) }, "At most at once")}
                options={Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} item${i ? "s" : ""}` }))}
                className="w-32"
              />
            )}
          />
          <SettingsRow
            label="Plan approval"
            layout="stacked"
            control={(ids) => (
              <Radios<PlanApproval>
                name="gate"
                labelledBy={ids.labelId}
                disabled={!editable}
                value={s.plan_approval ?? "milestone_first"}
                onChange={(p) => void set({ plan_approval: p }, "Plan approval")}
                options={[
                  { value: "every", label: "Every item", help: "Each plan waits for a yes." },
                  { value: "milestone_first", label: "The first item of each milestone", help: "Later items in the milestone follow the approved plan’s shape." },
                  { value: "none", label: "None", help: "Plans run when written. Pull requests still need review." },
                ]}
              />
            )}
          />
          <SettingsRow
            label="Stop for a person"
            layout="toggle"
            help="Hold the next milestone until someone looks at the last one’s end check."
            control={(ids) => (
              <Switch checked={!!s.stop_between_milestones} labelledBy={ids.labelId} describedBy={ids.helpId} disabled={!editable} testId="switch-stop" onChange={(on) => void set({ stop_between_milestones: on }, "Stop for a person")} />
            )}
          />
        </div>
      </Section>

      <Section title="Budget">
        <div className={box}>
          <SettingsRow
            label="Token budget"
            testId="set-budget"
            help={
              <>
                When it’s reached, running items finish their round, nothing new starts, and {owner || "the owner"} is told.{" "}
                <Link href="/settings/budget" className={`rounded text-fg-secondary underline decoration-line-strong underline-offset-4 hover:text-fg ${focusRing}`}>
                  See it in dollars in Settings, Budget
                </Link>
              </>
            }
            control={(ids) => (
              <div className="flex items-center gap-2">
                <input
                  id={ids.inputId}
                  aria-describedby={ids.helpId}
                  inputMode="numeric"
                  data-testid="budget-input"
                  disabled={!editable}
                  value={Number.isFinite(budgetNumber) && budget !== "" ? budgetNumber.toLocaleString("en-US") : budget}
                  onChange={(e) => setBudget(e.target.value)}
                  onBlur={saveBudget}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveBudget();
                  }}
                  className={`${inputClass} w-36 text-numeric`}
                />
                <span className="text-sm text-fg-muted">tokens</span>
              </div>
            )}
          />
          <SettingsRow
            label="Count laptop runs"
            layout="toggle"
            help="Tokens on people’s own Claude plans are shown, but not counted against the budget."
            control={(ids) => (
              <Switch checked={!!s.count_laptop_tokens} labelledBy={ids.labelId} describedBy={ids.helpId} disabled={!editable} testId="switch-laptop" onChange={(on) => void set({ count_laptop_tokens: on }, "Count laptop runs")} />
            )}
          />
        </div>
      </Section>

      <Section title="Pull requests">
        <div className={box}>
          <SettingsRow
            label="Branches and pull requests"
            layout="stacked"
            control={(ids) => (
              <Radios<PrMode>
                name="pr"
                labelledBy={ids.labelId}
                disabled={!editable}
                value={s.pr_mode ?? "per_item"}
                onChange={(p) => void set({ pr_mode: p }, "Branches and pull requests")}
                options={[
                  { value: "per_item", label: "One pull request per item", help: "Recommended. Small reviews; an item can be reverted alone." },
                  { value: "stacked_milestone", label: "Stacked per milestone", help: "Each item builds on the one before; CoderHelm restacks when a lower one changes." },
                  { value: "shared_branch", label: "One shared branch", help: "One pull request at the end. Only for a short spike." },
                ]}
              />
            )}
          />
          <SettingsRow label="Merge" help="When the review is approved and checks pass, in the voyage’s order." control={() => <span className="text-sm text-fg-secondary">When approved and green</span>} />
        </div>
      </Section>

      <Section title={trackerName || "Tickets"}>
        <div className={box}>
          <SettingsRow
            label="Tickets"
            help={
              trackerName ? (
                <>
                  {tracker.jira ? (
                    <>
                      Mirrored to {v.sync?.parent_url ? <a href={v.sync.parent_url} target="_blank" rel="noreferrer" className={`rounded text-accent underline decoration-accent-line underline-offset-4 hover:text-accent-strong ${focusRing}`}>{v.sync.parent_key}</a> : v.sync?.parent_key ?? "an epic"}
                      {tracker.jira_project ? ` in ${tracker.jira_project}` : ""}.
                    </>
                  ) : (
                    <>Mirrored to GitHub issues{tracker.github_repo ? ` in ${tracker.github_repo}` : ""}.</>
                  )}{" "}
                  Change to linked, or to no tickets; nothing in {trackerName} is deleted.
                </>
              ) : (
                "No tickets. Add Jira or GitHub issues later; nothing is made until you press Create."
              )
            }
            control={() => (
              <button type="button" className={buttonClass("secondary", "sm")} disabled={!editable} onClick={() => setTrackerOpen(true)} data-testid="tracker-change">
                Change
              </button>
            )}
          />
          {onSyncEpic && (tracker.jira || !trackerName) && (
            <SettingsRow label="Jira epic" layout="stacked" control={() => <EpicSettings v={v} editable={editable} act={onSyncEpic} busy={busy} />} />
          )}
          {trackerName && (
            <>
              <SettingsRow
                label="When both sides change"
                layout="stacked"
                control={(ids) => (
                  <Radios<ConflictRule>
                    name="clash"
                    labelledBy={ids.labelId}
                    disabled={!editable}
                    value={s.on_conflict ?? "split"}
                    onChange={(c) => void set({ on_conflict: c }, "When both sides change")}
                    options={[
                      {
                        value: "split",
                        label: tracker.jira && tracker.jira_epic ? "Jira wins what people write (summary, description, assignee, rank, estimate); the voyage keeps run state and its order links" : `${trackerName} wins status, assignee and sprint; the voyage keeps checks and order`,
                        help: "Recommended. You can keep the other side’s value on any clash.",
                      },
                      { value: "ask_each_time", label: "Ask each time", help: "A line in For you for every clash" },
                    ]}
                  />
                )}
              />
              <SettingsRow
                label={`A ticket deleted in ${trackerName}`}
                help={s.on_deleted === "recreate" ? `Make the ticket again and tell ${owner || "the owner"}.` : `Remove the item from the voyage and tell ${owner || "the owner"}. Its merged code stays.`}
                control={(ids) => (
                  <Select<DeletedTicket>
                    id={ids.inputId}
                    aria-labelledby={ids.labelId}
                    disabled={!editable}
                    value={s.on_deleted ?? "remove_and_tell"}
                    onChange={(d) => void set({ on_deleted: d }, "A ticket deleted")}
                    options={[
                      { value: "remove_and_tell", label: "Remove and tell" },
                      { value: "recreate", label: "Make it again" },
                    ]}
                    className="w-48"
                  />
                )}
              />
            </>
          )}
        </div>
      </Section>

      <Section title="Notifications">
        <div className={box}>
          <SettingsRow
            label="Digest"
            help="On the days something needs an answer or is stuck: what it is, and what changed."
            control={(ids) => (
              <div className="flex flex-wrap gap-2">
                <Select
                  id={ids.inputId}
                  aria-labelledby={ids.labelId}
                  disabled={!editable}
                  value={s.digest_hour == null ? "off" : String(s.digest_hour)}
                  onChange={(h) => void set({ digest_hour: h === "off" ? null : Number(h) }, "Digest")}
                  options={[{ value: "off", label: "Off" }, ...[7, 8, 9, 10, 12, 17].map((h) => ({ value: String(h), label: `Daily at ${String(h).padStart(2, "0")}:00` }))]}
                  className="w-44"
                />
                <Select
                  aria-label="Who gets the digest"
                  disabled={!editable || s.digest_hour == null}
                  value={(s.digest_to ?? []).length ? "everyone" : "owner"}
                  onChange={(w) => void set({ digest_to: w === "everyone" ? peopleOn(v) : [] }, "Who gets the digest")}
                  options={[
                    { value: "owner", label: v.owner_name || "The owner" },
                    { value: "everyone", label: "Everyone on the voyage" },
                  ]}
                  className="w-40"
                />
              </div>
            )}
          />
          <SettingsRow
            label="Weekly summary"
            layout="toggle"
            help={`To everyone on the voyage, Monday ${String(s.digest_hour ?? 9).padStart(2, "0")}:00.`}
            control={(ids) => <Switch checked={!!s.weekly} labelledBy={ids.labelId} describedBy={ids.helpId} disabled={!editable} testId="switch-weekly" onChange={(on) => void set({ weekly: on }, "Weekly summary")} />}
          />
          <SlackRow v={v} editable={editable} set={set} />
        </div>
      </Section>

      <Section title="Archive or abandon">
        <div className="divide-y divide-line rounded-lg border border-bad-line bg-surface">
          <SettingsRow
            label="Archive"
            help={`Hide it from the list. History, decisions${trackerName ? ` and ${trackerName} links` : ""} are kept.`}
            control={() => (
              <button type="button" className={buttonClass("secondary", "sm")} disabled={!editable} onClick={onArchive} data-testid="archive">
                Archive
              </button>
            )}
          />
          {can.includes("abandon") && (
            <SettingsRow
              label="Abandon"
              help={`Stop running items, close open pull requests and delete their branches. Merged code stays.${trackerName ? ` ${trackerName} tickets get a comment, not deleted.` : ""}`}
              control={() => (
                <button type="button" className={buttonClass("danger", "sm")} disabled={v.state === "abandoned"} onClick={onAbandon} data-testid="abandon">
                  Abandon…
                </button>
              )}
            />
          )}
        </div>
      </Section>

      <TrackerDialog open={trackerOpen} onOpenChange={setTrackerOpen} tracker={tracker} onSave={onTracker} />
    </div>
  );
}

/** Everyone working the voyage's items, for "Everyone on the voyage". */
function peopleOn(v: Voyage): string[] {
  return everyoneOn(v);
}

function SlackRow({ v, editable, set }: { v: Voyage; editable: boolean; set: (p: Partial<Settings>, what: string) => Promise<boolean> }) {
  const [channel, setChannel] = useState(v.settings.slack_channel ?? "");
  useEffect(() => setChannel(v.settings.slack_channel ?? ""), [v.settings.slack_channel]);
  const commit = () => {
    const c = channel.trim();
    const next = c ? (c.startsWith("#") ? c : `#${c}`) : null;
    if ((next ?? null) !== (v.settings.slack_channel ?? null)) void set({ slack_channel: next }, "Slack");
  };
  return (
    <SettingsRow
      label="Slack"
      help="Stuck items, questions and milestone ends. Leave it empty for none."
      control={(ids) => (
        <input
          id={ids.inputId}
          aria-describedby={ids.helpId}
          data-testid="slack-input"
          disabled={!editable}
          value={channel}
          placeholder="#channel"
          onChange={(e) => setChannel(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && commit()}
          className={`${inputClass} w-48`}
        />
      )}
    />
  );
}

function TrackerDialog({ open, onOpenChange, tracker, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; tracker: Tracker; onSave: (t: Tracker) => Promise<boolean> }) {
  const [jira, setJira] = useState(!!tracker.jira);
  const [github, setGithub] = useState(!!tracker.github);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setJira(!!tracker.jira);
      setGithub(!!tracker.github);
    }
    // Only when it opens: a refresh of the page must not clear what was ticked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const row = (checked: boolean, on: (v: boolean) => void, label: string, help: ReactNode) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => on(e.target.checked)} className={`mt-0.5 h-4 w-4 shrink-0 accent-[var(--ch-accent-solid)] ${focusRing}`} />
      <span>
        <span className="text-fg">{label}</span>
        <span className="block text-xs text-fg-muted">{help}</span>
      </span>
    </label>
  );
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Where tickets live"
      description="Nothing is deleted. Neither ticked means no tickets: the plan stays on this page."
      testId="tracker-dialog"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <ModalCancel />
          <button
            type="button"
            className={buttonClass("primary")}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await onSave({ ...tracker, jira, github });
              setBusy(false);
              if (ok) onOpenChange(false);
            }}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {row(jira, setJira, "Jira", "An epic and one story per item, with blocks links for the order.")}
        {row(github, setGithub, "GitHub issues", "A parent issue with sub-issues, blocked by for the order.")}
        {!jira && !github && <Callout variant="neutral" live={false}>The tickets made so far stay where they are, with a comment saying the voyage moved.</Callout>}
      </div>
    </Modal>
  );
}
