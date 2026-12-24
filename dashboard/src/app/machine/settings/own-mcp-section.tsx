"use client";

// "Use my MCP servers" on one machine's settings, in three groups: the
// connectors of the person's Claude account (claude.ai), the MCP servers they
// set up in Claude Code on this machine, and the servers a repository brings in
// its .mcp.json. Each is on or off for runs on this machine, with why. On by
// default for everything the person set up; off for a repository's server they
// never approved and for production settings. Tools marked read only run; every
// other tool asks first, and so does each tool of a live system (mail, a
// database) until the person turns it on themselves.
// The runner reports names and tool annotations only: commands, URLs,
// headers and keys stay on the machine.

import { Callout } from "@/components/callout";
import { SectionHeading } from "@/components/page";
import { SettingsRow, Switch } from "@/components/settings";
import { Code } from "@/components/settings/code";
import { linkButton } from "@/components/ui";
import type { LocalRunsPolicy, Machine, PersonSettings } from "@/lib/local-runs";
import { asksForAll, byRepo, choiceFor, decide, groupOf, groupTitle, MCP_GROUPS, OWN_MCP_DEFAULT, serverKey, serversByName, shownName, stateWord, teamRefuses, toolsWord, transportWord, wentOff, whereWord, withChoice, type McpChoice, type McpGroup, type OwnMcpPolicy, type OwnServer } from "@/lib/own-mcp";

/** What each group is, in a line. */
function groupNote(g: McpGroup, verb: string): string {
  if (g === "account") return `Connectors you added at claude.ai. Runs get them while Claude on this ${verb} is signed in with that account.`;
  if (g === "repo") return "Servers a repository lists in its .mcp.json. One you haven't approved here stays off until you turn it on. Your yes is for that repository, and for the server as it is now.";
  return `Servers in your Claude Code settings on this ${verb}.`;
}

export function OwnMcpSection({
  machine,
  settings: s,
  policy,
  saving,
  onSave,
}: {
  machine: Machine;
  settings: PersonSettings;
  policy: LocalRunsPolicy | null;
  saving: boolean;
  onSave: (next: PersonSettings, what: string) => void;
}) {
  const team = policy?.own_mcp ?? OWN_MCP_DEFAULT;
  const verb = machine.os === "macos" ? "Mac" : "machine";
  const choices: McpChoice[] = s.mcp?.[machine.device_id] ?? [];
  const repos = byRepo(machine);
  const servers = serversByName(machine.own_mcp, repos);
  const off = team.on ? wentOff(machine.own_mcp, s.mcp_were_on?.[machine.device_id], choices, team, repos) : [];
  const setChoices = (next: McpChoice[], what: string) => {
    const mcp = { ...(s.mcp ?? {}) };
    if (next.length) mcp[machine.device_id] = next;
    else delete mcp[machine.device_id];
    // A choice for a server ends the note that it went off.
    const { [machine.device_id]: were, ...others } = s.mcp_were_on ?? {};
    const left = (were ?? []).filter((n) => n !== what);
    onSave({ ...s, mcp, ...(s.mcp_were_on ? { mcp_were_on: left.length ? { ...others, [machine.device_id]: left } : others } : {}) }, what);
  };
  const choose = (srv: OwnServer, on: boolean | null) => setChoices(withChoice(srv, on, choices, repos), srv.name);

  return (
    <section id="own-mcp" aria-labelledby="own-mcp-heading" className="min-w-0 scroll-mt-6" data-testid="own-mcp">
      <h2 id="own-mcp-heading" className="text-sm font-semibold text-fg">
        Use my MCP servers
      </h2>
      <p className="mt-1 max-w-prose text-sm text-fg-muted">
        Runs on this {verb} use the connectors on your Claude account and the MCP servers you set up in Claude Code. Tools marked read only run; every other tool asks you first. Mail, chat, payment, cloud and database servers ask for each tool.
      </p>
      <div className="mt-3 min-w-0 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {!team.on ? (
          <div className="px-4 py-4">
            <Callout variant="neutral" title="Your team turned this off" live={false} testId="own-mcp-off">
              <p className="text-fg-secondary">Runs use only CoderHelm&rsquo;s own tools. An admin can turn it back on in Settings, Local runs.</p>
            </Callout>
          </div>
        ) : !machine.own_mcp ? (
          <p className="px-4 py-4 text-sm text-fg-muted" data-testid="own-mcp-waiting">
            The runner lists your MCP servers the next time it checks in.
          </p>
        ) : servers.length === 0 ? (
          <p className="px-4 py-4 text-sm text-fg-muted" data-testid="own-mcp-empty">
            No connectors on your Claude account and no MCP servers in your Claude Code settings on this {verb}. Add a connector at claude.ai, or a server with <Code>claude mcp add</Code>, and it shows here within 10 minutes.
          </p>
        ) : (
          <>
            {off.length > 0 && (
              <div className="px-4 py-4">
                <Callout variant="warning" title={off.length === 1 ? "1 server that was on is off now" : `${off.length} servers that were on are off now`} live={false} testId="own-mcp-went-off">
                  <ul className="space-y-2 text-fg-secondary">
                    {off.map((x) => (
                      <li key={serverKey(x)}>
                        <span className="font-medium text-fg">{shownName(x)}</span> ({whereWord(x)}): {x.why}.{" "}
                        <button type="button" className={linkButton} disabled={saving} onClick={() => choose(x, true)}>
                          Turn on {shownName(x)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </Callout>
              </div>
            )}
            {MCP_GROUPS.map((g) => <McpGroupRows key={g} group={g} servers={servers.filter((x) => groupOf(x) === g)} verb={verb} choices={choices} repos={repos} team={team} saving={saving} choose={choose} />)}
          </>
        )}
        <p className="px-4 py-3 text-xs text-fg-muted" data-testid="own-mcp-never">
          Each server runs with your own settings and sign-ins on this {verb}; its keys and addresses never reach CoderHelm. A run that used one says so on its page and in the pull request, since the cloud and the reviewer can&rsquo;t call it. The same switches in a terminal: <Code>coderhelm settings mcp</Code>.
        </p>
      </div>
    </section>
  );
}

function McpGroupRows({
  group,
  servers,
  verb,
  choices,
  repos,
  team,
  saving,
  choose,
}: {
  group: McpGroup;
  servers: OwnServer[];
  verb: string;
  choices: McpChoice[];
  repos: boolean;
  team: OwnMcpPolicy;
  saving: boolean;
  choose: (srv: OwnServer, on: boolean | null) => void;
}) {
  return (
    <div className="min-w-0" data-testid="own-mcp-group" data-group={group}>
      <div className="border-b border-line bg-canvas px-4 py-2.5">
        <SectionHeading level={3} count={servers.length || undefined}>
          {groupTitle(group, verb)}
        </SectionHeading>
        <p className="mt-0.5 max-w-prose text-xs text-fg-muted">{groupNote(group, verb)}</p>
      </div>
      {servers.length === 0 ? (
        <p className="px-4 py-3 text-sm text-fg-secondary" data-testid="own-mcp-group-empty">
          None.
        </p>
      ) : (
        <div className="divide-y divide-line">
          {servers.map((srv) => {
            const d = decide(srv, choices, team, repos);
            const refused = teamRefuses(team, srv.name);
            const asks = asksForAll(srv);
            const differs = d.chosen && (d.on !== srv.default_on || (d.on && asks));
            const state = d.on ? stateWord(srv) : null;
            const leftOut = d.on ? srv.left_out : "";
            // A yes from here holds for what the machine listed: a newer listing needs a new one.
            const newer = !!leftOut && !!srv.look && srv.look !== choiceFor(srv, choices, repos)?.look;
            return (
              <SettingsRow
                key={serverKey(srv)}
                layout="toggle"
                label={shownName(srv)}
                testId="own-mcp-server"
                help={srv.scope === "account" ? `${whereWord(srv)} · ${toolsWord(srv)}` : `${whereWord(srv)} · ${transportWord(srv.transport, verb)} · ${toolsWord(srv, d.chosen && d.on)}`}
                control={(ids) => (
                  <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={d.on} disabled={!!refused || saving} onChange={(v) => choose(srv, v)} />
                )}
              >
                <p className="text-xs text-fg-secondary" data-testid="own-mcp-why">
                  {leftOut ? (
                    <>
                      <span className="font-medium text-fg">On, but runs leave it out:</span> {leftOut}.
                    </>
                  ) : (
                    <>
                      <span className="font-medium text-fg">{d.on ? "On" : "Off"}:</span> {d.why}.{state && ` ${state}`}
                    </>
                  )}
                  {newer && (
                    <>
                      {" "}
                      <button type="button" className={`${linkButton} !text-xs mr-2`} disabled={saving} onClick={() => choose(srv, true)}>
                        Approve it as it is now
                      </button>
                    </>
                  )}
                  {asks && d.on && !d.chosen && srv.tools.some((t) => t.read_only) && (
                    <>
                      {" "}
                      <button type="button" className={`${linkButton} !text-xs`} disabled={saving} onClick={() => choose(srv, true)}>
                        Let its read only tools run
                      </button>
                    </>
                  )}
                  {differs && (
                    <>
                      {" "}
                      <button type="button" className={`${linkButton} !text-xs`} disabled={saving} onClick={() => choose(srv, null)}>
                        Back to the default ({asks ? "each tool asks" : srv.default_on ? "on" : "off"})
                      </button>
                    </>
                  )}
                </p>
              </SettingsRow>
            );
          })}
        </div>
      )}
    </div>
  );
}
