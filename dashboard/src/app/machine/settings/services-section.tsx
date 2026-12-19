"use client";

// Your machine, Settings, Docker and local services: whether the runner may
// start a repo's services (its compose file, or a failing CI job's services)
// for tests on this machine, within the team's bounds. The runner owns Docker:
// it checks the file from the server's copy first, publishes ports on this
// machine only, and removes everything with its volumes when the round ends.
// Claude never gets Docker itself. Off until the person turns it on.

import { useState } from "react";
import { Select } from "@/components/select";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import {
  ENGINE_WORD,
  SERVICES_DEFAULTS,
  registryWord,
  type EngineChoice,
  type Machine,
  type RepoServices,
  type ServicesPolicy,
  offByWords,
  type TurnedOff,
} from "@/lib/local-runs";

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 border-l-2 border-line pl-4 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-fg-muted">{k}</dt>
          <dd className="min-w-0 text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Docker as the runner found it, in words. */
export function foundWords(m: Machine, machineWord: string): string {
  const d = m.docker;
  if (!d) return "The runner checks within 10 minutes of you turning this on";
  if (d.state === "running") return `${d.engine || "Docker"}, running`;
  if (d.state === "not_running") return `${d.engine || "Docker"} isn't running. The runner never starts it for you.`;
  return `Docker isn't installed on this ${machineWord}. Docker Desktop, Colima, OrbStack and Podman all work; Colima and Podman are free.`;
}

const range = (max: number) => Array.from({ length: Math.max(1, max) }, (_, i) => String(i + 1));

export function MachineServicesSection({
  machine,
  repos,
  mine,
  team,
  offBy,
  machineWord,
  saving,
  onChange,
}: {
  /** Who turned local services off for the team, when an admin did. */
  offBy?: TurnedOff;
  machine: Machine;
  /** The repos this machine runs. */
  repos: string[];
  /** The person's choices on this machine. */
  mine: RepoServices[];
  team: ServicesPolicy | undefined;
  /** "Mac" or "machine". */
  machineWord: string;
  saving: boolean;
  onChange: (next: RepoServices[], what: string) => void;
}) {
  const t: ServicesPolicy = { ...SERVICES_DEFAULTS, ...(team ?? {}) };
  const [picked, setPicked] = useState<string>(() => mine.find((c) => c.on)?.repo ?? repos[0] ?? "");
  const repo = repos.includes(picked) ? picked : repos[0] ?? "";
  // A repo with no choice is on, as the server grants it.
  const current: RepoServices = mine.find((c) => c.repo === repo) ?? { repo, on: true, engine: "auto", cpus: 2, memory_gb: 2, disk_gb: 5, pull: "team" };
  const c = {
    ...current,
    cpus: Math.min(current.cpus, t.max_cpus),
    memory_gb: Math.min(current.memory_gb, t.max_memory_gb),
    disk_gb: Math.min(current.disk_gb, t.max_disk_gb),
  };
  const put = (patch: Partial<RepoServices>, what: string) => onChange([...mine.filter((x) => x.repo !== repo), { ...c, ...patch }], what);
  const teamOff = !t.on;
  const on = !teamOff && c.on;
  const regs = t.registries.map(registryWord).join(", ") || "none";
  const engines: { value: EngineChoice; label: string }[] = [
    { value: "auto", label: "The one docker uses now" },
    ...(["docker_desktop", "colima", "orbstack", "podman"] as const).filter((e) => t.engines.includes(e)).map((e) => ({ value: e as EngineChoice, label: ENGINE_WORD[e] })),
  ];

  return (
    <SettingsSection id="services" title="Docker and local services">
      {repos.length > 1 && (
        <SettingsRow
          label="Repo"
          help={`Each repo has its own choice on this ${machineWord}.`}
          control={(ids) => <Select id={ids.inputId} aria-labelledby={ids.labelId} value={repo} onChange={(v) => setPicked(v)} options={repos.map((r) => ({ value: r, label: r }))} />}
        />
      )}
      <SettingsRow
        layout="toggle"
        label="Start this repo's services for tests"
        help={
          teamOff
            ? `${offByWords(offBy)}. While it is off, ${repo || "a repo"}'s services don't start for tests. Claude never gets Docker itself.`
            : `The runner starts services from ${repo || "the repo"}'s compose file, checks the file first, and removes everything when the round ends. Claude never gets Docker itself.`
        }
        testId="machine-services-on"
        control={(ids) => (
          <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={on} disabled={teamOff || saving || !repo} onChange={(v) => put({ on: v }, "Local services")} />
        )}
      >
        {on && (
          <Facts
            rows={[
              ["Found", foundWords(machine, machineWord)],
              ["File", "The compose file at the pull request's base, or the failing CI job's services"],
              ["Limits", `${c.cpus} CPU${c.cpus === 1 ? "" : "s"}, ${c.memory_gb} GB memory, ${c.disk_gb} GB disk, as your team allows`],
            ]}
          />
        )}
      </SettingsRow>
      {on && (
        <>
          <SettingsRow
            label="Pull images"
            help={`Only from registries your team allows: ${regs}.`}
            testId="machine-services-pull"
            control={(ids) => (
              <Select
                id={ids.inputId}
                aria-labelledby={ids.labelId}
                value={c.pull}
                onChange={(v) => put({ pull: v }, "Pull images")}
                options={[
                  { value: "team", label: "As my team allows" },
                  { value: "never", label: `Only images on this ${machineWord}` },
                ]}
              />
            )}
          />
          <SettingsRow
            label="Most per round"
            help={`Within your team's ${t.max_cpus} CPUs, ${t.max_memory_gb} GB memory and ${t.max_disk_gb} GB disk. Services stop after ${t.max_minutes} minutes.`}
            testId="machine-services-limits"
            control={() => (
              <div className="flex flex-wrap gap-2">
                <Select aria-label="CPUs" value={String(c.cpus)} onChange={(v) => put({ cpus: Number(v) }, "CPUs")} options={range(t.max_cpus).map((n) => ({ value: n, label: `${n} CPU${n === "1" ? "" : "s"}` }))} />
                <Select aria-label="Memory" value={String(c.memory_gb)} onChange={(v) => put({ memory_gb: Number(v) }, "Memory")} options={range(t.max_memory_gb).map((n) => ({ value: n, label: `${n} GB memory` }))} />
                <Select aria-label="Disk" value={String(c.disk_gb)} onChange={(v) => put({ disk_gb: Number(v) }, "Disk")} options={range(t.max_disk_gb).map((n) => ({ value: n, label: `${n} GB disk` }))} />
              </div>
            )}
          />
          <SettingsRow
            label="Engine"
            help={
              t.require_isolated_engine
                ? "Your team requires an engine that can't see your files: a Colima profile that mounts only the runner's folder, or Docker Desktop with Enhanced Container Isolation."
                : "The runner never starts or installs an engine. A Colima profile that mounts only the runner's folder keeps containers away from your files."
            }
            testId="machine-services-engine"
            control={(ids) => <Select id={ids.inputId} aria-labelledby={ids.labelId} value={c.engine} onChange={(v) => put({ engine: v }, "Engine")} options={engines} />}
          />
        </>
      )}
    </SettingsSection>
  );
}
