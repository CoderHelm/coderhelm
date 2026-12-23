"use client";

// "Use my setup" on one machine's settings: the parts of the person's own
// Claude setup runs of one repo may use on this machine, one switch each.
// The person's own skills, helper agents, CLAUDE.md and tool versions (mise)
// are on for every repo, within what the team allows, until turned off for every repo or for
// one. Everything else is off until turned on. The runner lists what there
// is (names and descriptions only) and copies each item into the run's own
// files, checked again before every run. Hooks, shell profiles, .env files
// and cloud or GitHub credentials are never used.

import { useState } from "react";
import { Callout } from "@/components/callout";
import { Select } from "@/components/select";
import { SettingsRow, Switch } from "@/components/settings";
import { buttonClass, focusRing } from "@/components/ui";
import type { LocalRunsPolicy, Machine, PersonSettings } from "@/lib/local-runs";
import { defaultPick, pickOf, SETUP_POLICY_DEFAULT, type InvItem, type RepoSetup, type SetupOff } from "@/lib/own-setup";

const EVERY = "";

export function OwnSetupSection({
  machine,
  settings: s,
  policy,
  repos,
  saving,
  onSave,
}: {
  machine: Machine;
  settings: PersonSettings;
  policy: LocalRunsPolicy | null;
  repos: string[];
  saving: boolean;
  onSave: (next: PersonSettings, what: string) => void;
}) {
  const byDefault = !!machine.setup?.by_default;
  const [picked, setRepo] = useState<string | null>(null);
  const repo = picked ?? (byDefault ? EVERY : (s.repos.find((r) => repos.includes(r)) ?? repos[0] ?? ""));
  const every = byDefault && repo === EVERY;
  const team = policy?.own_setup ?? SETUP_POLICY_DEFAULT;
  const inv = machine.setup ?? null;
  const verb = machine.os === "macos" ? "Mac" : "machine";
  const saved: RepoSetup | undefined = s.setup?.[machine.device_id]?.[repo];
  const off: SetupOff = s.setup_off?.[machine.device_id] ?? {};
  // A repo with nothing saved shows, and is first saved from, what its runs use.
  const pick: RepoSetup = pickOf(saved, byDefault && inv ? defaultPick(inv, off) : {});
  const set = (next: RepoSetup, what: string) =>
    onSave({ ...s, setup: { ...(s.setup ?? {}), [machine.device_id]: { ...(s.setup?.[machine.device_id] ?? {}), [repo]: next } } }, what);
  const setOff = (next: SetupOff, what: string) => onSave({ ...s, setup_off: { ...(s.setup_off ?? {}), [machine.device_id]: next } }, what);
  const forget = () => {
    const { [repo]: _gone, ...rest } = s.setup?.[machine.device_id] ?? {};
    onSave({ ...s, setup: { ...(s.setup ?? {}), [machine.device_id]: rest } }, `Your setup in ${repo}`);
  };
  const toggleList = (list: string[] | undefined, id: string, on: boolean) => (on ? [...new Set([...(list ?? []), id])] : (list ?? []).filter((x) => x !== id));
  const allows = (k: "skills" | "agents" | "mcp" | "claude_md" | "toolchains" | "memory") => team.on && team.kinds.includes(k);
  const teamOff = !team.on;
  const outEverywhere = (kind: "skills" | "agents", id: string) => !!off[kind] || !!(kind === "skills" ? off.skill_ids : off.agent_ids)?.includes(id);
  // "Every repo": an item is on unless kept out. Turning one on where the whole kind was off keeps the others out by name.
  const setEvery = (kind: "skills" | "agents", items: InvItem[], id: string, on: boolean, what: string) => {
    const key = kind === "skills" ? "skill_ids" : "agent_ids";
    const out = off[kind] ? [...new Set([...(off[key] ?? []), ...items.filter((i) => i.id.startsWith("user:")).map((i) => i.id)])] : (off[key] ?? []);
    setOff({ ...off, [kind]: false, [key]: toggleList(out, id, !on) }, what);
  };
  const skills = (inv?.skills ?? []).filter((k) => !every || k.id.startsWith("user:"));
  const agents = (inv?.agents ?? []).filter((a) => !every || a.id.startsWith("user:"));

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 id="own-setup-heading" className="text-sm font-semibold text-fg">Use my setup</h2>
        <p className="mt-1 max-w-prose text-sm text-fg-muted">
          {every ? (
            <>Runs on this {verb} use your own skills, helper agents, CLAUDE.md and tool versions. Turn off what they shouldn&rsquo;t.</>
          ) : byDefault ? (
            <>
              {saved && !saved.adds ? "Your choice for" : "The same as every repo for"} {repo} on this {verb}.
            </>
          ) : (
            <>Off until you turn each one on. Only for {repo || "the repo you pick"} on this {verb}.</>
          )}
        </p>
      </div>
      {repos.length > 0 && (
        <div className="w-56 max-w-full">
          <Select aria-label="Repo" className="w-full" value={repo} onChange={(v) => setRepo(v)} options={[...(byDefault ? [{ value: EVERY, label: "Every repo" }] : []), ...repos.map((r) => ({ value: r, label: r }))]} />
        </div>
      )}
    </div>
  );

  return (
    <section id="own-setup" aria-labelledby="own-setup-heading" className="min-w-0 scroll-mt-6" data-testid="own-setup">
      {header}
      <div className="mt-3 min-w-0 divide-y divide-line rounded-lg border border-line bg-surface">
        <p className="px-4 py-4 text-sm text-fg-secondary">
          Runs on this {verb} use a locked copy of Claude Code{byDefault ? " with the parts of your own setup that are on here" : ". Turn on the parts of your own setup they may use"}. Each one is checked again before every run, and your team&rsquo;s rules always win.
        </p>
        {!every && byDefault && saved && !saved.adds ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm text-fg-secondary">{repo} has its own choice.</p>
            <button type="button" disabled={saving} onClick={forget} className={buttonClass("secondary", "sm")} data-testid="own-setup-same">
              Use the same as every repo
            </button>
          </div>
        ) : null}
        {teamOff ? (
          <div className="px-4 py-4">
            <Callout variant="neutral" title="Your team hasn't turned this on" live={false} testId="own-setup-off">
              <p className="text-fg-secondary">An admin can, in Settings, Local runs, under People&rsquo;s own setup. Until then runs use only CoderHelm&rsquo;s locked setup.</p>
            </Callout>
          </div>
        ) : !inv ? (
          <p className="px-4 py-4 text-sm text-fg-muted">The runner lists what your Claude setup has the next time it checks in. Nothing is read until then.</p>
        ) : (
          <>
            {(allows("skills") || allows("agents")) && (skills.length > 0 || agents.length > 0) && (
              <Group title="Skills and helpers">
                {allows("skills") &&
                  skills.map((k) => {
                    const out = outEverywhere("skills", k.id);
                    const on = every ? !out : !out && !!pick.skills?.includes(k.id);
                    const refused = k.refused || "";
                    return (
                      <SettingsRow
                        key={k.id}
                        layout="toggle"
                        label={k.name}
                        help={refused ? `Not offered: ${refused}` : !every && out ? "Off for every repo" : `${k.source === "~/.claude/skills" ? "Skill in ~/.claude/skills" : k.source}${k.description ? ` · ${k.description}` : ""}`}
                        testId="own-skill"
                        control={(ids) => (
                          <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={on && !refused} disabled={!!refused || saving || (!every && out)} onChange={(v) => every ? setEvery("skills", skills, k.id, v, k.name) : set({ ...pick, skills: toggleList(pick.skills, k.id, v), skill_scripts: v ? pick.skill_scripts : (pick.skill_scripts ?? []).filter((x) => x !== k.id) }, k.name)} />
                        )}
                      >
                        {on && !every && k.has_scripts ? (
                          <label className="flex items-start gap-2 text-xs text-fg-muted">
                            <input type="checkbox" className={`mt-0.5 h-4 w-4 accent-accent-solid ${focusRing}`} checked={!!pick.skill_scripts?.includes(k.id)} onChange={(e) => set({ ...pick, skill_scripts: toggleList(pick.skill_scripts, k.id, e.target.checked) }, `${k.name} scripts`)} />
                            <span>And its scripts. Each script must start with a command runs may use, or the skill isn&rsquo;t used.</span>
                          </label>
                        ) : null}
                      </SettingsRow>
                    );
                  })}
                {allows("agents") &&
                  agents.map((a) => {
                    const out = outEverywhere("agents", a.id);
                    const refused = a.refused || "";
                    return (
                      <SettingsRow
                        key={a.id}
                        layout="toggle"
                        label={a.name}
                        help={refused ? `Not offered: ${refused}` : !every && out ? "Off for every repo" : `Helper agent with only the run's tools${a.description ? ` · ${a.description}` : ""}`}
                        testId="own-agent"
                        control={(ids) => (
                          <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!out && !refused && (every || !!pick.agents?.includes(a.id))} disabled={!!refused || saving || (!every && out)} onChange={(v) => every ? setEvery("agents", agents, a.id, v, a.name) : set({ ...pick, agents: toggleList(pick.agents, a.id, v) }, a.name)} />
                        )}
                      />
                    );
                  })}
              </Group>
            )}

            <Group title="Instructions and tools">
              {allows("claude_md") && (
                <SettingsRow
                  layout="toggle"
                  label="My CLAUDE.md"
                  help={inv.claude_md_lines != null ? `~/.claude/CLAUDE.md, ${inv.claude_md_lines} lines. Read by Claude, never sent to CoderHelm. Your team's rules come after it and win.` : "You have no ~/.claude/CLAUDE.md on this machine."}
                  testId="own-claude-md"
                  control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!off.claude_md && inv.claude_md_lines != null && (every || !!pick.claude_md)} disabled={inv.claude_md_lines == null || saving || (!every && !!off.claude_md)} onChange={(v) => every ? setOff({ ...off, claude_md: !v }, "My CLAUDE.md") : set({ ...pick, claude_md: v }, "My CLAUDE.md")} />}
                />
              )}
              {allows("toolchains") && (
                <SettingsRow
                  layout="toggle"
                  label="Toolchains on my PATH"
                  help={`${inv.toolchains?.length ? `${inv.toolchains.join(", ")}. ` : ""}${inv.mise ? "The runner installs the versions a repo pins with mise before Claude starts." : "Install mise to let the runner install the versions a repo pins before Claude starts."}`}
                  testId="own-toolchains"
                  control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!off.toolchains && !!inv.mise && (every || !!pick.toolchain_install)} disabled={!inv.mise || saving || (!every && !!off.toolchains)} onChange={(v) => every ? setOff({ ...off, toolchains: !v }, "Toolchains") : set({ ...pick, toolchain_install: v }, "Toolchains")} />}
                />
              )}
              {!every && (
              <SettingsRow
                layout="toggle"
                label="Hosts on my company network"
                help={team.private_hosts.length ? `${team.private_hosts.join(", ")} · only hosts your team lists` : "Your team lists no hosts, so runs reach none."}
                testId="own-hosts"
                control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!!pick.private_hosts && team.private_hosts.length > 0} disabled={!team.private_hosts.length || saving} onChange={(v) => set({ ...pick, private_hosts: v }, "Company network")} />}
              />
              )}
              {!every && allows("memory") && (
                <SettingsRow
                  layout="toggle"
                  label="My auto memory, read only"
                  help={inv.memory ? "What your own Claude remembered about this repo. Runs read it and never write to it." : "Your Claude keeps no auto memory on this machine."}
                  testId="own-memory"
                  control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!!pick.auto_memory && !!inv.memory} disabled={!inv.memory || saving} onChange={(v) => set({ ...pick, auto_memory: v }, "Auto memory")} />}
                />
              )}
            </Group>
          </>
        )}
        {inv && !teamOff && (
          <p className="px-4 py-3 text-xs text-fg-muted" data-testid="own-setup-sent">
            CoderHelm is sent only the names, descriptions and counts shown here, and the names of what a run used, never the files. Lines of your CLAUDE.md that look like secrets are kept from the run too.
          </p>
        )}
        <p className="px-4 py-3 text-xs text-fg-muted" data-testid="own-setup-never">
          Your MCP servers have their own switches, above. Never used, whatever you turn on: your hooks, your shell profile, .env files, cloud and GitHub credentials. A run that used your setup says so on its page and in the pull request, so the cloud and the reviewer know what they can&rsquo;t repeat.
        </p>
      </div>
    </section>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="px-4 pt-3 text-xs font-medium text-fg-muted">{title}</p>
      <div className="divide-y divide-line">{children}</div>
    </div>
  );
}
