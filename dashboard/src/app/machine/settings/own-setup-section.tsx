"use client";

// "Use my setup" on one machine's settings: the parts of the person's own
// Claude setup runs of one repo may use on this machine, one switch each.
// Off until turned on, within what the team allows. The runner lists what
// there is (names and descriptions only) and copies each chosen item into
// the run's own files, checked again before every run. Hooks, shell
// profiles, .env files and cloud or GitHub credentials are never used.

import { useState } from "react";
import { Callout } from "@/components/callout";
import { Select } from "@/components/select";
import { SettingsRow, Switch } from "@/components/settings";
import { focusRing, linkButton } from "@/components/ui";
import type { LocalRunsPolicy, Machine, PersonSettings } from "@/lib/local-runs";
import { loginCommand, mcpNotOffered, SETUP_POLICY_DEFAULT, type InvMcp, type RepoSetup } from "@/lib/own-setup";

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
  const [repo, setRepo] = useState<string>(() => s.repos.find((r) => repos.includes(r)) ?? repos[0] ?? "");
  const [toolsOpen, setToolsOpen] = useState<string | null>(null);
  const team = policy?.own_setup ?? SETUP_POLICY_DEFAULT;
  const inv = machine.setup ?? null;
  const verb = machine.os === "macos" ? "Mac" : "machine";
  const pick: RepoSetup = s.setup?.[machine.device_id]?.[repo] ?? {};
  const set = (next: RepoSetup, what: string) =>
    onSave({ ...s, setup: { ...(s.setup ?? {}), [machine.device_id]: { ...(s.setup?.[machine.device_id] ?? {}), [repo]: next } } }, what);
  const toggleList = (list: string[] | undefined, id: string, on: boolean) => (on ? [...new Set([...(list ?? []), id])] : (list ?? []).filter((x) => x !== id));
  const allows = (k: "skills" | "agents" | "mcp" | "claude_md" | "toolchains" | "memory") => team.on && team.kinds.includes(k);
  const off = !team.on;

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 id="own-setup-heading" className="text-sm font-semibold text-fg">Use my setup</h2>
        <p className="mt-1 max-w-prose text-sm text-fg-muted">
          Off until you turn each one on. Only for {repo || "the repo you pick"} on this {verb}.
        </p>
      </div>
      {repos.length > 0 && (
        <div className="w-56 max-w-full">
          <Select aria-label="Repo" className="w-full" value={repo} onChange={(v) => setRepo(v)} options={repos.map((r) => ({ value: r, label: r }))} />
        </div>
      )}
    </div>
  );

  return (
    <section id="own-setup" aria-labelledby="own-setup-heading" className="min-w-0 scroll-mt-6" data-testid="own-setup">
      {header}
      <div className="mt-3 min-w-0 divide-y divide-line rounded-lg border border-line bg-surface">
        <p className="px-4 py-4 text-sm text-fg-secondary">
          Runs on this {verb} use a locked copy of Claude Code. Turn on the parts of your own setup they may use. Each one is checked again before every run, and your team&rsquo;s blocks always win.
        </p>
        {off ? (
          <div className="px-4 py-4">
            <Callout variant="neutral" title="Your team hasn't turned this on" live={false} testId="own-setup-off">
              <p className="text-fg-secondary">An admin can, in Settings, Local runs, under People&rsquo;s own setup. Until then runs use only CoderHelm&rsquo;s locked setup.</p>
            </Callout>
          </div>
        ) : !inv ? (
          <p className="px-4 py-4 text-sm text-fg-muted">The runner lists what your Claude setup has the next time it checks in. Nothing is read until then.</p>
        ) : (
          <>
            {(allows("skills") || allows("agents")) && (inv.skills.length > 0 || inv.agents.length > 0) && (
              <Group title="Skills and helpers">
                {allows("skills") &&
                  inv.skills.map((k) => {
                    const on = !!pick.skills?.includes(k.id);
                    const refused = k.refused || "";
                    return (
                      <SettingsRow
                        key={k.id}
                        layout="toggle"
                        label={k.name}
                        help={refused ? `Not offered: ${refused}` : `${k.source === "~/.claude/skills" ? "Skill in ~/.claude/skills" : k.source}${k.description ? ` · ${k.description}` : ""}`}
                        testId="own-skill"
                        control={(ids) => (
                          <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={on && !refused} disabled={!!refused || saving} onChange={(v) => set({ ...pick, skills: toggleList(pick.skills, k.id, v), skill_scripts: v ? pick.skill_scripts : (pick.skill_scripts ?? []).filter((x) => x !== k.id) }, k.name)} />
                        )}
                      >
                        {on && k.has_scripts ? (
                          <label className="flex items-start gap-2 text-xs text-fg-muted">
                            <input type="checkbox" className={`mt-0.5 h-4 w-4 accent-accent-solid ${focusRing}`} checked={!!pick.skill_scripts?.includes(k.id)} onChange={(e) => set({ ...pick, skill_scripts: toggleList(pick.skill_scripts, k.id, e.target.checked) }, `${k.name} scripts`)} />
                            <span>And its scripts. Each script must start with a command runs may use, or the skill isn&rsquo;t used.</span>
                          </label>
                        ) : null}
                      </SettingsRow>
                    );
                  })}
                {allows("agents") &&
                  inv.agents.map((a) => {
                    const refused = a.refused || "";
                    return (
                      <SettingsRow
                        key={a.id}
                        layout="toggle"
                        label={a.name}
                        help={refused ? `Not offered: ${refused}` : "Helper agent · read only tools"}
                        testId="own-agent"
                        control={(ids) => (
                          <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!!pick.agents?.includes(a.id) && !refused} disabled={!!refused || saving} onChange={(v) => set({ ...pick, agents: toggleList(pick.agents, a.id, v) }, a.name)} />
                        )}
                      />
                    );
                  })}
              </Group>
            )}

            {allows("mcp") && inv.mcp.length > 0 && (
              <Group title="MCP servers">
                {inv.mcp.map((m) => {
                  const not = mcpNotOffered(team, m);
                  const chosen = pick.mcp?.find((x) => x.server === m.name);
                  const readOnly = m.tools.filter((t) => t.read_only).map((t) => t.name);
                  const on = !!chosen && !not;
                  return (
                    <SettingsRow
                      key={m.name}
                      layout="toggle"
                      label={m.name}
                      help={mcpHelp(m, not, chosen?.tools ?? [])}
                      testId="own-mcp"
                      control={(ids) => (
                        <Switch
                          id={ids.inputId}
                          labelledBy={ids.labelId}
                          describedBy={ids.helpId}
                          checked={on}
                          disabled={!!not || saving}
                          onChange={(v) =>
                            set({ ...pick, mcp: v ? [...(pick.mcp ?? []).filter((x) => x.server !== m.name), { server: m.name, tools: readOnly }] : (pick.mcp ?? []).filter((x) => x.server !== m.name) }, m.name)
                          }
                        />
                      )}
                    >
                      {on ? (
                        <div className="space-y-2">
                          <button type="button" className={linkButton} aria-expanded={toolsOpen === m.name} onClick={() => setToolsOpen(toolsOpen === m.name ? null : m.name)}>
                            Choose tools
                          </button>
                          {toolsOpen === m.name && (
                            <ul className="space-y-1.5" data-testid="own-mcp-tools">
                              {m.tools.map((t) => (
                                <li key={t.name}>
                                  <label className="flex items-center gap-2 text-xs text-fg-muted">
                                    <input
                                      type="checkbox"
                                      disabled={!t.read_only}
                                      checked={t.read_only && !!chosen?.tools.includes(t.name)}
                                      className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                                      onChange={(e) => set({ ...pick, mcp: (pick.mcp ?? []).map((x) => (x.server === m.name ? { ...x, tools: toggleList(x.tools, t.name, e.target.checked) } : x)) }, `${m.name} tools`)}
                                    />
                                    <span className="font-mono text-fg-secondary">{t.name}</span>
                                    {t.read_only ? "read only" : "changes things: never offered"}
                                  </label>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : null}
                    </SettingsRow>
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
                  control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!!pick.claude_md && inv.claude_md_lines != null} disabled={inv.claude_md_lines == null || saving} onChange={(v) => set({ ...pick, claude_md: v }, "My CLAUDE.md")} />}
                />
              )}
              {allows("toolchains") && (
                <SettingsRow
                  layout="toggle"
                  label="Toolchains on my PATH"
                  help={`${inv.toolchains?.length ? `${inv.toolchains.join(", ")}. ` : ""}${inv.mise ? "The runner runs mise install for this repo before Claude starts." : "Install mise to let the runner install this repo's versions before Claude starts."}`}
                  testId="own-toolchains"
                  control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!!pick.toolchain_install && !!inv.mise} disabled={!inv.mise || saving} onChange={(v) => set({ ...pick, toolchain_install: v }, "Toolchains")} />}
                />
              )}
              <SettingsRow
                layout="toggle"
                label="Hosts on my company network"
                help={team.private_hosts.length ? `${team.private_hosts.join(", ")} · only hosts your team lists` : "Your team lists no hosts, so runs reach none."}
                testId="own-hosts"
                control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!!pick.private_hosts && team.private_hosts.length > 0} disabled={!team.private_hosts.length || saving} onChange={(v) => set({ ...pick, private_hosts: v }, "Company network")} />}
              />
              {allows("memory") && (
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
        <p className="px-4 py-3 text-xs text-fg-muted" data-testid="own-setup-never">
          Never used, whatever you turn on: your hooks, your shell profile, .env files, cloud and GitHub credentials. A run that used your setup says so on its page and in the pull request, so the cloud and the reviewer know what they can&rsquo;t repeat.
        </p>
      </div>
    </section>
  );
}

function mcpHelp(m: InvMcp, not: string | null, chosen: string[]): string {
  const place = m.place === "local" ? "Local server" : "Remote server";
  if (not === "needs a sign in first") return `${place} · needs a sign in first: run ${loginCommand(m.name)}`;
  if (not) return `${place} · not offered: ${not}`;
  const ro = m.tools.filter((t) => t.read_only);
  if (!m.tools.length) return `${place} · its tools are listed the next time the runner checks in`;
  const picked = ro.filter((t) => chosen.includes(t.name)).map((t) => t.name);
  return `${place} · ${picked.length || ro.length} of ${m.tools.length} tools: ${(picked.length ? picked : ro.map((t) => t.name)).join(", ")} (read only)`;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="px-4 pt-3 text-xs font-medium text-fg-muted">{title}</p>
      <div className="divide-y divide-line">{children}</div>
    </div>
  );
}
