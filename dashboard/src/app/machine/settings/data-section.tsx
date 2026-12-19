"use client";

// Your machine, Settings, Data: the team's data sources (through CoderHelm,
// set by the team) and the person's own dev database on this machine (their
// own connection, in this machine's keychain), when the team allows it.

import { Pill } from "@/components/local/parts";
import { Code, SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { offByWords, type DataSide } from "@/lib/local-runs";

export function MachineDataSection({
  team,
  on,
  machineWord,
  saving,
  onChange,
}: {
  team: DataSide | undefined;
  on: boolean;
  /** "Mac" or "machine". */
  machineWord: string;
  saving: boolean;
  onChange: (on: boolean) => void;
}) {
  // On unless an admin turned it off: a team that never chose reads on.
  const sources = team?.team_sources ?? true;
  const allowed = team?.own_databases ?? true;
  return (
    <SettingsSection id="data" title="Data">
      <SettingsRow
        layout="toggle"
        label="The team's data sources"
        help={
          sources
            ? `Runs query the team's data sources through CoderHelm with read-only connections. No password reaches this ${machineWord}. An admin can turn it off.`
            : `${offByWords(team?.team_sources_off)}. An admin can turn it back on; queries then go through CoderHelm with read-only connections, and no password reaches this ${machineWord}.`
        }
        testId="machine-data-team"
        control={() => <Pill tone={sources ? "success" : "muted"} label={sources ? "On" : "Off"} testId="machine-data-team-pill" />}
      />
      <SettingsRow
        layout="toggle"
        label="My own dev database"
        marks={
          <span className="rounded-sm border border-line-strong bg-control px-1.5 text-xs text-fg-secondary" data-testid="machine-data-allowed">
            {allowed ? "Allowed by your team" : team?.own_databases_off ? `Turned off by ${team.own_databases_off.by || "an admin"}` : "Not allowed by your team"}
          </span>
        }
        help={`Your connection, kept in this ${machineWord}'s keychain. Read only, 200 rows at most. Only row counts and column names go to CoderHelm.`}
        testId="machine-data-own"
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={allowed && on} disabled={!allowed || saving} onChange={onChange} />}
      >
        {allowed && on ? (
          <div className="space-y-2 text-sm text-fg-secondary" data-testid="machine-data-own-how">
            <p>
              Add the connection on this {machineWord} with <Code>coderhelm data add</Code>. It never leaves the {machineWord}, and Claude never sees it: the runner opens it for each query.
            </p>
            <p>
              Hosts your team allows: {(team?.allowed_hosts ?? []).join(", ") || "none"}.
              {(team?.never_hosts ?? []).length ? ` Never: ${(team?.never_hosts ?? []).join(", ")}.` : ""}
            </p>
          </div>
        ) : null}
      </SettingsRow>
    </SettingsSection>
  );
}
