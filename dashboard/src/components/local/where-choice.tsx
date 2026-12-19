"use client";

// Give to CoderHelm's "Where it runs": Run on my machine, or Run in cloud,
// with one line under it that says what happens (the routing rule's words).
// Shown only while the team allows runs on machines. Someone without a machine sees "Run on my machine (set up)".

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloudIcon, LaptopIcon } from "../icons";
import { focusRing, linkButton } from "../ui";
import { localApi, mainMachine, type Me } from "@/lib/local-runs";
import { machineWords, type MachineChoice } from "@/lib/team-work";
import { teamWorkApi } from "@/lib/team-work-api";
import { Select } from "../select";
import { Ico } from "./parts";
import { machineStatus, runsTickets } from "@/lib/machine-status";
import { whereLine } from "./machine-status";
import { machineChanged } from "@/hooks/use-machine-status";

/** `machine:<id>`: one machine of the team, for this run (admins). */
export type WhereTo = "local" | "cloud" | `machine:${string}`;

/** The team's machines whose owners allow tickets as team work: an admin may send this one run there. Empty for everyone else. */
export function useTeamMachines(): MachineChoice[] {
  const [ms, setMs] = useState<MachineChoice[]>([]);
  useEffect(() => {
    teamWorkApi
      .get()
      .then((v) => setMs(v.machines.filter((m) => m.team_work.includes("assigned"))))
      .catch(() => setMs([]));
  }, []);
  return ms;
}

/** The one line under the choice (12.6). */
export function whereHint(me: Me, where: WhereTo, repo?: string, policyRepos?: string[]): string {
  const m = mainMachine(me);
  const n = me.team.fallback_minutes;
  if (repo && policyRepos && policyRepos.length && !policyRepos.some((r) => r.toLowerCase() === repo.toLowerCase())) return "This repo runs in CoderHelm's cloud.";
  if (where === "cloud") return "Runs in CoderHelm's cloud, on the team's token budget.";
  if (where.startsWith("machine:")) return "Runs on that machine with its owner's Claude plan, as team work. If it can't take it then, it runs in CoderHelm's cloud and the run says why.";
  if (!m) return "Set up your machine first. Until then it runs in CoderHelm's cloud.";
  // "Run on my machine" is the person's own choice: their machine's answer
  // decides (its readiness, offline, paused), not their everyday on/off.
  const s = machineStatus(m, { ...me, settings: { ...me.settings, on: true, paused: false } });
  if (s.state === "offline") return `${m.machine_name} is offline. ${n ? `Runs in CoderHelm's cloud after ${n} minutes.` : "It waits for it to come back."}`;
  if (!runsTickets(s)) return whereLine(s);
  if (s.state === "couldnt_check") return `Runs on ${m.machine_name}: it's ready. ${s.reason}`.trim();
  return `Runs on ${m.machine_name}: it's ready.`;
}

export function useLocalMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    localApi
      .me()
      .then((m) => {
        setMe(m);
        // The menu's dot says the same as this sheet, from now on on every page.
        machineChanged(m);
      })
      .catch(() => setMe(null));
  }, []);
  return me;
}

export function WhereChoice({ me, value, onChange, repo, policyRepos }: { me: Me; value: WhereTo; onChange: (w: WhereTo) => void; repo?: string; policyRepos?: string[] }) {
  const m = mainMachine(me);
  const team = useTeamMachines().filter((t) => t.device_id !== m?.device_id);
  const teamPick = value.startsWith("machine:") ? value : team[0] ? (`machine:${team[0].device_id}` as WhereTo) : null;
  const name = "give-where";
  const opt = (w: WhereTo, title: string, icon: React.ReactNode, extra?: React.ReactNode, disabled = false) => (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 ${value === w ? "border-accent-line bg-accent-soft" : "border-line hover:bg-hover"} ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      data-testid={`give-where-${w}`}
    >
      <input type="radio" name={name} checked={value === w} disabled={disabled} onChange={() => onChange(w)} className={`mt-1 h-4 w-4 accent-accent-solid ${focusRing}`} />
      <Ico className="mt-1 text-fg-muted">{icon}</Ico>
      <span className="min-w-0">
        <span className="block font-medium text-fg">{title}</span>
        {extra}
      </span>
    </label>
  );
  return (
    <fieldset className="space-y-2" data-testid="give-where">
      <legend className="mb-2 text-section-title text-fg">Where it runs</legend>
      {m
        ? opt("local", "Run on my machine", <LaptopIcon />)
        : opt(
            "local",
            "Run on my machine (set up)",
            <LaptopIcon />,
            <span className="block text-xs text-fg-muted">
              Set up, about 2 minutes.{" "}
              <Link href="/machine" className={linkButton}>Set up your machine</Link>
            </span>,
            true,
          )}
      {opt("cloud", "Run in cloud", <CloudIcon />)}
      {teamPick && (
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 ${value.startsWith("machine:") ? "border-accent-line bg-accent-soft" : "border-line hover:bg-hover"}`}
          data-testid="give-where-machine"
        >
          <input type="radio" name="give-where" checked={value.startsWith("machine:")} onChange={() => onChange(teamPick)} className={`mt-1 h-4 w-4 accent-accent-solid ${focusRing}`} />
          <Ico className="mt-1 text-fg-muted"><LaptopIcon /></Ico>
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-fg">Run on a team machine</span>
            {value.startsWith("machine:") && team.length > 0 && (
              <Select<WhereTo>
                aria-label="Team machine"
                size="sm"
                className="mt-2"
                value={value}
                onChange={onChange}
                options={team.map((t) => ({ value: `machine:${t.device_id}` as WhereTo, label: machineWords(t), description: t.state === "ready" ? "Ready" : "Not ready now" }))}
              />
            )}
          </span>
        </label>
      )}
      <p role="status" className="text-fg-secondary" data-testid="give-where-hint">
        {whereHint(me, value, repo, policyRepos)}
      </p>
    </fieldset>
  );
}

/** Where a give goes first: the machine when it is ready, else the cloud. */
export function defaultWhere(me: Me | null): WhereTo {
  const m = me ? mainMachine(me) : null;
  if (!m || !me) return "cloud";
  return runsTickets(machineStatus(m, { ...me, settings: { ...me.settings, on: true, paused: false } })) ? "local" : "cloud";
}
