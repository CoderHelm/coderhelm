"use client";

// Your machine right after it connects, before anything has run: one next
// step in the main column instead of empty cards. With no repos chosen, the
// step is picking them (one click each, saved in place); once chosen, it is
// "Ready. Give it a ticket" with the three ways to start one. The number of
// tickets at the same time is changed in place, here and on the Now card,
// through the same settings call as the machine's settings page.

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CheckIcon } from "../icons";
import { Select } from "../select";
import { buttonClass, linkButton } from "../ui";
import { useToast } from "../toast";
import { Ico } from "./parts";
import { SectionHeading } from "../page";
import { api, ApiError } from "@/lib/api";
import { localApi, type Machine, type Me, type PersonSettings } from "@/lib/local-runs";

/** Saves the person's settings with the version check, says so with a toast, and reloads on a conflict. */
export function useSaveSettings(onChanged: () => void) {
  const { toast } = useToast();
  return async (next: PersonSettings, what: string): Promise<boolean> => {
    try {
      await localApi.saveSettings(next);
      toast(`${what} saved`, "success");
      onChanged();
      return true;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 412)) {
        toast("These settings changed somewhere else. Showing the newest now.", "error");
        onChanged();
      } else toast("Couldn't save that. Check your connection and try again.", "error");
      return false;
    }
  };
}

const SLOT_HELP = "More at once uses more of your laptop and your Claude plan's limits.";
const ticketsWord = (n: number) => (n === 1 ? "1 ticket" : `${n} tickets`);

/** Tickets at the same time, 1 to 3, as a small select that saves on change. */
export function SlotsSelect({ me, onChanged, testId = "slots-select" }: { me: Me; onChanged: () => void; testId?: string }) {
  const save = useSaveSettings(onChanged);
  const [value, setValue] = useState(String(me.settings.slots));
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(String(me.settings.slots)), [me.settings.slots]);
  return (
    <Select
      size="sm"
      aria-label="Tickets at the same time"
      value={value}
      disabled={busy}
      data-testid={testId}
      onChange={async (v) => {
        if (v === value) return;
        const before = value;
        setValue(v);
        setBusy(true);
        const ok = await save({ ...me.settings, slots: Number(v) }, "Tickets at the same time");
        if (!ok) setValue(before);
        setBusy(false);
      }}
      options={[
        { value: "1", label: "1 at a time" },
        { value: "2", label: "2 at a time" },
        { value: "3", label: "3 at a time" },
      ]}
    />
  );
}

/** The help line that goes next to the select. */
export function SlotsHelp() {
  return <p className="text-xs text-fg-muted">{SLOT_HELP}</p>;
}

/** "Runs 1 ticket at a time. Change", which opens the select in place. */
function SlotsLine({ me, onChanged }: { me: Me; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <p className="text-sm text-fg-secondary" data-testid="slots-line">
        Runs {ticketsWord(me.settings.slots)} at a time.{" "}
        <button type="button" className={linkButton} onClick={() => setOpen(true)} data-testid="slots-change">
          Change
        </button>
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" data-testid="slots-line">
      <SlotsSelect me={me} onChanged={onChanged} />
      <SlotsHelp />
    </div>
  );
}

const allKey = (deviceId: string) => `coderhelm.machine.every-repo.${deviceId}`;

/** Whether the person chose to keep every repo on this machine (nothing to pick). */
export function everyRepoChosen(deviceId: string): boolean {
  try {
    return window.localStorage.getItem(allKey(deviceId)) === "1";
  } catch {
    return false;
  }
}

/** The team's repos with a clone on this machine, and where: what the runner reported (names only). */
export function foundOnMachine(m: Machine): { repo: string; path: string }[] {
  return (m.projects?.repos ?? [])
    .map((f) => ({ repo: f.repo, path: f.clones.find((c) => !c.gone)?.path ?? "" }))
    .filter((f) => f.path !== "");
}

/** The one org every repo is under, if there is one: then rows show only the repo name. */
export function oneOrg(repos: string[]): string | null {
  const orgs = new Set(repos.map((r) => r.split("/")[0]));
  return orgs.size === 1 && repos.length > 0 ? [...orgs][0] : null;
}

/** One repo row: a checkbox, the name (wrapped, never cut) and where its clone is. */
function RepoCheck({ repo, org, path, checked, busy, onToggle }: { repo: string; org: string | null; path?: string; checked: boolean; busy: boolean; onToggle: () => void }) {
  const name = org ? repo.slice(org.length + 1) : repo;
  return (
    <li className="min-w-0">
      <label className="-mx-2 flex min-h-10 cursor-pointer items-start gap-2.5 rounded-md px-2 py-2 hover:bg-hover">
        <input type="checkbox" checked={checked} disabled={busy} onChange={onToggle} aria-label={repo} className="mt-0.5 h-4 w-4 shrink-0 accent-accent-solid" data-testid="pick-repo" data-repo={repo} />
        <span className="min-w-0">
          <span className="block font-mono text-sm text-fg [overflow-wrap:anywhere]" data-testid="pick-repo-name">{name}</span>
          {path && <span className="mt-0.5 block font-mono text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="pick-repo-path">{path}</span>}
        </span>
      </label>
    </li>
  );
}

/**
 * The first step after connecting: the repos this machine runs. The ones
 * the runner found a clone of on this machine come ticked, with their
 * folder; the team's other repos follow, unticked. So with the defaults it
 * is one click. Until some are picked, the runner takes tickets for any
 * repo the person can read, so "Use every repo" keeps that and just closes
 * the step.
 */
export function PickRepos({ me, machine, onChanged, onEvery }: { me: Me; machine: Machine; onChanged: () => void; onEvery: () => void }) {
  const save = useSaveSettings(onChanged);
  const [repos, setRepos] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api
      .listRepos()
      .then((r) => setRepos(r.repos.filter((x) => x.enabled !== false).map((x) => x.name).sort((a, b) => a.localeCompare(b))))
      .catch(() => setFailed(true));
  }, []);
  const team = repos ?? [];
  const found = foundOnMachine(machine).filter((f) => team.some((t) => t.toLowerCase() === f.repo.toLowerCase())).sort((a, b) => a.repo.localeCompare(b.repo));
  const foundKey = found.map((f) => f.repo).join(",");
  const others = team.filter((t) => !found.some((f) => f.repo.toLowerCase() === t.toLowerCase()));
  // The clones found start ticked, until the person changes something.
  const chosen = picked ?? found.map((f) => f.repo);
  useEffect(() => setPicked(null), [foundKey]);
  const org = oneOrg(team);
  const toggle = (repo: string) => setPicked(chosen.includes(repo) ? chosen.filter((x) => x !== repo) : [...chosen, repo]);
  const mac = machine.os === "macos" ? "Mac" : "machine";
  return (
    <section aria-labelledby="pick-h" className="min-w-0 rounded-lg border border-line-emphasis bg-surface p-4 sm:p-5" data-testid="pick-repos" data-found={found.length}>
      <h2 id="pick-h" className="text-base font-semibold text-fg-strong">Pick the repos this machine runs</h2>
      <p className="mt-1 text-sm text-fg-secondary">Only these run here; the rest run in CoderHelm&rsquo;s cloud. Until you pick, it takes tickets for any repo you can read.</p>
      {org && (
        <p className="mt-1 text-xs text-fg-muted">
          All in <span className="font-mono text-fg-secondary" data-testid="pick-org">{org}</span>
        </p>
      )}
      {repos === null && !failed ? (
        <p className="mt-4 text-sm text-fg-muted">Loading your team&rsquo;s repos…</p>
      ) : failed || !team.length ? (
        <p className="mt-4 text-sm text-fg-muted">{failed ? "Your team's repos couldn't be read. Try again in a moment." : "CoderHelm doesn't see any repos for your team yet."}</p>
      ) : (
        <div className="mt-4 space-y-4">
          {found.length > 0 ? (
            <div data-testid="pick-found">
              <SectionHeading level={3} count={found.length}>Found on this {mac}</SectionHeading>
              <ul className="mt-1 grid gap-x-4 sm:grid-cols-2" aria-label={`Found on this ${mac}`}>
                {found.map((f) => (
                  <RepoCheck key={f.repo} repo={f.repo} org={org} path={f.path} checked={chosen.includes(f.repo)} busy={busy} onToggle={() => toggle(f.repo)} />
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-fg-muted" data-testid="pick-none-found">
              No clones of these found on this {mac} yet. Run <code className="rounded-sm border border-line bg-inset px-1 font-mono text-xs text-fg-secondary">coderhelm add</code> in a repo&rsquo;s folder and it&rsquo;s picked here.
            </p>
          )}
          {others.length > 0 && (
            <div data-testid="pick-others">
              <SectionHeading level={3} count={others.length}>{found.length ? "Other repos you can access" : "Repos you can access"}</SectionHeading>
              <ul className="mt-1 grid gap-x-4 sm:grid-cols-2" aria-label="Other repos you can access">
                {others.map((repo) => (
                  <RepoCheck key={repo} repo={repo} org={org} checked={chosen.includes(repo)} busy={busy} onToggle={() => toggle(repo)} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || chosen.length === 0}
          className={buttonClass("primary", "md")}
          data-testid="pick-repos-save"
          onClick={async () => {
            setBusy(true);
            await save({ ...me.settings, repos: chosen }, chosen.length === 1 ? "1 repo" : `${chosen.length} repos`);
            setBusy(false);
          }}
        >
          {chosen.length > 1 ? `Run these ${chosen.length} here` : "Run it here"}
        </button>
        <button
          type="button"
          disabled={busy}
          className={buttonClass("ghost", "md")}
          data-testid="pick-every-repo"
          onClick={() => {
            try {
              window.localStorage.setItem(allKey(machine.device_id), "1");
            } catch {
              /* the step just closes for this visit */
            }
            onEvery();
          }}
        >
          Use every repo
        </button>
      </div>
    </section>
  );
}

/**
 * Clones of the team's repos found on this machine after repos were
 * picked: suggested with an Add button, never added by themselves.
 */
export function FoundSuggestions({ me, machine, onChanged }: { me: Me; machine: Machine; onChanged: () => void }) {
  const save = useSaveSettings(onChanged);
  const [busy, setBusy] = useState("");
  const picked = me.settings.repos.map((r) => r.toLowerCase());
  const extra = picked.length ? foundOnMachine(machine).filter((f) => !picked.includes(f.repo.toLowerCase())) : [];
  if (!extra.length) return null;
  const mac = machine.os === "macos" ? "Mac" : "machine";
  return (
    <div className="border-t border-line px-4 py-3" data-testid="found-suggestions">
      <SectionHeading level={3}>Also on this {mac}, not picked</SectionHeading>
      <ul className="mt-1 space-y-1">
        {extra.map((f) => (
          <li key={f.repo} className="flex items-center justify-between gap-3 py-1" data-testid="found-suggestion">
            <span className="min-w-0">
              <span className="block font-mono text-sm text-fg [overflow-wrap:anywhere]">{f.repo}</span>
              <span className="block font-mono text-xs text-fg-muted [overflow-wrap:anywhere]">{f.path}</span>
            </span>
            <button
              type="button"
              disabled={!!busy}
              className={`${buttonClass("secondary", "sm")} shrink-0`}
              aria-label={`Add ${f.repo}`}
              data-testid="found-add"
              onClick={async () => {
                setBusy(f.repo);
                await save({ ...me.settings, repos: [...me.settings.repos, f.repo] }, f.repo);
                setBusy("");
              }}
            >
              Add
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Repos are set and nothing has run yet: how to give it its first ticket. */
export function ReadyCard({ me, machineName, onChanged }: { me: Me; machineName: string; onChanged: () => void }) {
  const ways: { title: string; body: ReactNode }[] = [
    { title: "Give to CoderHelm", body: <>On a ticket in <Link href="/foryou" className={linkButton}>For you</Link>, choose Give to CoderHelm, then Run on my machine.</> },
    { title: "Navigator", body: <>Give a ticket from <Link href="/navigator" className={linkButton}>Navigator</Link>, the same way.</> },
    { title: "The label", body: <>Add the <code className="rounded-sm border border-line bg-inset px-1 font-mono text-xs text-fg-secondary">coderhelm</code> label to a ticket assigned to you, in Jira or GitHub.</> },
  ];
  return (
    <section aria-labelledby="ready-h" className="min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5" data-testid="machine-ready">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-good-soft text-good"><Ico size="h-3.5 w-3.5"><CheckIcon /></Ico></span>
        <h2 id="ready-h" className="text-base font-semibold text-fg-strong">Ready. Give it a ticket</h2>
      </div>
      <p className="mt-1 text-sm text-fg-secondary">Tickets assigned to you start on {machineName} once they&rsquo;re given to CoderHelm. Three ways:</p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-3">
        {ways.map((w, i) => (
          <li key={w.title} className="min-w-0 rounded-lg border border-line bg-raised px-3 py-3">
            <span className="flex items-center gap-2 text-sm font-medium text-fg">
              <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line-strong text-xs text-fg-muted">{i + 1}</span>
              {w.title}
            </span>
            <span className="mt-1 block text-xs text-fg-muted">{w.body}</span>
          </li>
        ))}
      </ol>
      <div className="mt-4 border-t border-line pt-3">
        <SlotsLine me={me} onChanged={onChanged} />
      </div>
    </section>
  );
}
