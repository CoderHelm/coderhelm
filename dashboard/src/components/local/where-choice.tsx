"use client";

// Give to CoderHelm's "Where it runs": Run on my machine, or Run in cloud,
// with one line under it that says what happens (the routing rule's words).
// Shown only while the team's local_runs flag is on and the team allows runs
// on machines. Someone without a machine sees "Run on my machine (set up)".

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloudIcon, LaptopIcon } from "../icons";
import { focusRing, linkButton } from "../ui";
import { useLocalRunsFlag } from "@/hooks/use-local-runs-flag";
import { localApi, mainMachine, type Me } from "@/lib/local-runs";
import { Ico } from "./parts";

export type WhereTo = "local" | "cloud";

/** The one line under the choice (12.6). */
export function whereHint(me: Me, where: WhereTo, repo?: string, policyRepos?: string[]): string {
  const m = mainMachine(me);
  const n = me.team.fallback_minutes;
  if (repo && policyRepos && policyRepos.length && !policyRepos.some((r) => r.toLowerCase() === repo.toLowerCase())) return "This repo runs in CoderHelm's cloud.";
  if (where === "cloud") return "Runs in CoderHelm's cloud, on the team's token budget.";
  if (!m) return "Set up your machine first. Until then it runs in CoderHelm's cloud.";
  if (m.state === "offline") return `${m.machine_name} is offline. ${n ? `Runs in CoderHelm's cloud after ${n} minutes.` : "It waits for it to come back."}`;
  if (m.state === "not_ready") return `${m.machine_name} can't take tickets right now. It runs in CoderHelm's cloud.`;
  if (me.team.paused) return "Runs on people's machines are paused for the team. It runs in CoderHelm's cloud.";
  return `Runs on ${m.machine_name}.`;
}

export function useLocalMe(): Me | null {
  const flag = useLocalRunsFlag();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (flag !== "on") return;
    localApi.me().then(setMe).catch(() => setMe(null));
  }, [flag]);
  return me;
}

export function WhereChoice({ me, value, onChange, repo, policyRepos }: { me: Me; value: WhereTo; onChange: (w: WhereTo) => void; repo?: string; policyRepos?: string[] }) {
  const m = mainMachine(me);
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
      <p role="status" className="text-fg-secondary" data-testid="give-where-hint">
        {whereHint(me, value, repo, policyRepos)}
      </p>
    </fieldset>
  );
}

/** Where a give goes first: the machine when it is ready, else the cloud. */
export function defaultWhere(me: Me | null): WhereTo {
  const m = me ? mainMachine(me) : null;
  return m && m.state === "ready" && !me?.team.paused ? "local" : "cloud";
}
