"use client";

// Your machine, Settings, Planning: whether runs that come to this machine
// are planned here too, the folder plans run in (picked for the person's
// repos unless they chose one), and the models a run on this machine uses
// (the team's, unless the person chose their own). All in the same settings
// record as every other machine choice.

import { useState } from "react";
import { Select } from "@/components/select";
import { Code, SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { buttonClass, linkButton, monoInputClass } from "@/components/ui";
import type { Machine, PersonSettings, TeamSide } from "@/lib/local-runs";
import { MODELS, modelName } from "@/lib/models";

/** "Team default (Claude Opus 5.6)", or "Team default" when the team's model isn't known here. */
export function teamDefaultLabel(team: string | undefined): string {
  return team ? `Team default (${modelName(team)})` : "Team default";
}

/** What a run here passes to Claude Code: "Runs here start Claude Code with claude-opus-5-6." Empty when the model isn't known here. */
export function runsWithLine(chosen: string | undefined, team: string | undefined): string {
  const id = chosen || team;
  return id ? `Runs here start your Claude Code with ${id}. ` : "";
}

/** Why a typed plan folder can't be saved; null when it can (this Mac checks the rest before the next plan). */
export function folderProblem(raw: string): string | null {
  const p = raw.trim().replace(/\/+$/, "");
  if (!p) return "Type a folder, or use Pick for me.";
  if (!p.startsWith("/") && !p.startsWith("~")) return "Use a full path, like ~/code.";
  const wide = ["~", "~/Documents", "~/Desktop", "~/Downloads", "~/Library", "/", "/Users"];
  if (wide.includes(p) || /^\/Users\/[^/]+$/.test(p) || /^\/Users\/[^/]+\/(Documents|Desktop|Downloads|Library)$/.test(p)) {
    return "That folder is too wide to plan in. Pick the folder that holds your repos.";
  }
  return null;
}

export function PlanSection({
  machine,
  settings: s,
  team,
  machineWord,
  saving,
  onSave,
}: {
  machine: Machine;
  settings: PersonSettings;
  team: TeamSide;
  /** "Mac" or "machine". */
  machineWord: string;
  saving: boolean;
  onSave: (next: PersonSettings, what: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const chosen = s.plan_folder?.[machine.device_id] ?? "";
  const [typed, setTyped] = useState(chosen);
  const problem = editing ? folderProblem(typed) : null;
  const runsHere = s.on !== false;
  const on = runsHere && s.plan_here !== false;
  const shown = chosen || machine.plan_folder || "";
  const models = MODELS.filter((m) => !m.legacy);
  const modelOptions = (team: string | undefined) => [
    { value: "team", label: teamDefaultLabel(team) },
    ...models.map((m) => ({ value: m.id, label: m.name })),
  ];
  const saveFolder = (path: string | null) => {
    const next = { ...(s.plan_folder ?? {}) };
    if (path) next[machine.device_id] = path.trim().replace(/\/+$/, "");
    else delete next[machine.device_id];
    onSave({ ...s, plan_folder: next }, "Where plans run");
    setEditing(false);
  };

  return (
    <SettingsSection id="planning" title="Planning" description={`Runs that come to this ${machineWord} use your own Claude plan, with your repos and context here.`}>
      <SettingsRow
        layout="toggle"
        label={`Plan on this ${machineWord} too`}
        help={
          runsHere
            ? `On: the plan is written here before the code, read-only. If this ${machineWord} is off or busy for two minutes, CoderHelm plans in its cloud and the run says why.`
            : `Turn on running tickets on this ${machineWord} first. Until then, plans are written in CoderHelm's cloud.`
        }
        testId="setting-plan-here"
        control={(ids) => (
          <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={on} disabled={!runsHere || saving} onChange={(v) => onSave({ ...s, plan_here: v }, `Plan on this ${machineWord} too`)} />
        )}
      />
      <SettingsRow
        layout="stacked"
        label="Where plans run"
        help={`Plans read this folder and never write to it, so they can see your other repos for context. It must hold the repo's clone.`}
        testId="setting-plan-folder"
        control={(ids) =>
          editing ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id={ids.inputId}
                  aria-labelledby={ids.labelId}
                  aria-describedby={`${ids.inputId}-problem`}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="~/code"
                  spellCheck={false}
                  autoComplete="off"
                  className={`${monoInputClass} min-w-0 flex-1 sm:max-w-sm`}
                />
                <button type="button" className={buttonClass("primary", "sm")} disabled={!!problem || saving} onClick={() => saveFolder(typed)}>
                  Save
                </button>
                <button type="button" className={buttonClass("secondary", "sm")} onClick={() => { setTyped(chosen); setEditing(false); }}>
                  Cancel
                </button>
              </div>
              <p id={`${ids.inputId}-problem`} aria-live="polite" className={`text-sm ${problem ? "text-bad" : "text-fg-muted"}`}>
                {problem ?? `Your ${machineWord} checks it before the next plan: it must be there, readable, and hold the repo's clone.`}
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="plan-folder-value">
              {shown ? <Code>{shown}</Code> : <span className="text-fg-muted">Picked at the first plan</span>}
              <span className="text-fg-muted">{chosen ? "Chosen by you" : "Picked for your repos"}</span>
              <button type="button" className={linkButton} disabled={saving} onClick={() => { setTyped(chosen || shown); setEditing(true); }}>
                Change
              </button>
              {chosen && (
                <button type="button" className={linkButton} disabled={saving} onClick={() => saveFolder(null)}>
                  Pick for me
                </button>
              )}
            </div>
          )
        }
      />
      <SettingsRow
        label="Planning model"
        help={`${runsWithLine(s.plan_model, team.plan_model)}Your own Claude plan must include it. If it doesn't, the plan uses the best model your plan has, and the run page says so.`}
        testId="setting-plan-model"
        control={(ids) => (
          <Select id={ids.inputId} aria-labelledby={ids.labelId} value={s.plan_model || "team"} onChange={(v) => onSave({ ...s, plan_model: v === "team" ? "" : v }, "Planning model")} options={modelOptions(team.plan_model)} />
        )}
      />
      <SettingsRow
        label="Coding model"
        help={`${runsWithLine(s.code_model, team.code_model)}Your Claude plan must include it, or the best one it has is used and the run page says so.`}
        testId="setting-code-model"
        control={(ids) => (
          <Select id={ids.inputId} aria-labelledby={ids.labelId} value={s.code_model || "team"} onChange={(v) => onSave({ ...s, code_model: v === "team" ? "" : v }, "Coding model")} options={modelOptions(team.code_model)} />
        )}
      />
    </SettingsSection>
  );
}
