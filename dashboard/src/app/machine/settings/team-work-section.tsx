"use client";

// Your machine, "Run team work here": the kinds of team work an admin may
// route to this machine ("Where work runs"). Each run uses the person's own
// Claude plan, so only the kinds they allow here come; setup starts a new
// machine on every kind. What runs here now as team
// work is listed with who routed it.

import { runHref } from "@/lib/links";
import Link from "next/link";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import type { RunRef } from "@/lib/local-runs";
import { CONSENT_NOTICE, KIND_HELP, KIND_LABEL, WORK_KINDS, type WorkKind } from "@/lib/team-work";

export function TeamWorkSection({
  verb,
  kinds,
  running,
  saving,
  onChange,
}: {
  /** "Mac", "machine". */
  verb: string;
  kinds: WorkKind[];
  running: RunRef[];
  saving: boolean;
  onChange: (kinds: WorkKind[], what: string) => void;
}) {
  const on = kinds.length > 0;
  const team = running.filter((r) => !!r.team);
  return (
    <SettingsSection
      id="team-work"
      title="Run team work here"
      description={`Let an admin route kinds of team work to this ${verb}, such as security fixes and alerts. Setup turns on every kind for a new ${verb}; turn off any you don't want here.`}
    >
      <SettingsRow
        layout="toggle"
        label={`Run team work on this ${verb}`}
        help={CONSENT_NOTICE}
        testId="setting-team-work"
        control={(ids) => (
          <Switch
            id={ids.inputId}
            labelledBy={ids.labelId}
            describedBy={ids.helpId}
            checked={on}
            disabled={saving}
            onChange={(v) => onChange(v ? [...WORK_KINDS] : [], v ? "Run team work here" : "Team work off")}
          />
        )}
      />
      {on &&
        WORK_KINDS.map((k) => (
          <SettingsRow
            key={k}
            layout="toggle"
            label={KIND_LABEL[k]}
            help={KIND_HELP[k]}
            testId={`team-work-${k}`}
            control={(ids) => (
              <Switch
                id={ids.inputId}
                labelledBy={ids.labelId}
                describedBy={ids.helpId}
                checked={kinds.includes(k)}
                disabled={saving}
                onChange={(v) => onChange(v ? [...kinds, k] : kinds.filter((x) => x !== k), KIND_LABEL[k])}
              />
            )}
          />
        ))}
      {team.length > 0 && (
        <div className="px-4 py-3" data-testid="team-work-running">
          <p className="text-xs font-medium text-fg-muted">Team work here now</p>
          <ul className="mt-1 space-y-1">
            {team.map((r) => (
              <li key={r.run_id} className="text-sm text-fg [overflow-wrap:anywhere]">
                <Link href={runHref(r.run_id)} className="hover:underline">{r.team}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SettingsSection>
  );
}
