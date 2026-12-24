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
// headers and keys stay on the machine. A repository's server that waits for a
// yes is shown first (mcp-review.tsx), without its secrets.

import { Children, useId, useState, type ReactNode } from "react";

import { Callout } from "@/components/callout";
import { CopyLine } from "@/components/local/parts";
import { SectionHeading } from "@/components/page";
import { Switch } from "@/components/settings";
import { Code } from "@/components/settings/code";
import { linkButton } from "@/components/ui";
import { fromWord } from "@/lib/mcp-shown";
import type { LocalRunsPolicy, Machine, PersonSettings } from "@/lib/local-runs";
import { approveCommand, asksForAll, byRepo, choiceFor, decide, groupOf, groupTitle, leftOutWhy, MCP_GROUPS, onWhy, OWN_MCP_DEFAULT, rowLine, serverKey, serversByName, shownName, stateWord, teamRefuses, wentOff, whereWord, withChoice, yesOnItsWay, type McpChoice, type McpGroup, type OwnMcpPolicy, type OwnServer } from "@/lib/own-mcp";
import { McpReview } from "./mcp-review";

/** A link inside a line of text: the line is no taller than the others. */
const inLine = `${linkButton} !inline !min-h-0 !py-0 !text-xs`;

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
  const [review, setReview] = useState("");
  const save = (srv: OwnServer, on: boolean | null) => setChoices(withChoice(srv, on, choices, repos), srv.name);
  // A server the machine shows is seen before the yes.
  const choose = (srv: OwnServer, on: boolean | null) => (on && srv.shown ? setReview(serverKey(srv)) : save(srv, on));
  const reviewed = servers.find((x) => serverKey(x) === review && x.shown);
  const approved = machine.own_mcp?.approved ?? [];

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
                        <button type="button" className={`${linkButton} !inline !min-h-0 !py-0`} disabled={saving} onClick={() => choose(x, true)}>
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
        {team.on && approved.length > 0 && (
          <div className="px-4 py-3" data-testid="own-mcp-approved">
            <SectionHeading level={3}>Last approvals</SectionHeading>
            <ul className="mt-1.5 space-y-1 text-xs text-fg-secondary">
              {approved.map((a) => (
                <li key={`${a.repo} ${a.server} ${a.at}`} className="[overflow-wrap:anywhere]">
                  <span className="font-medium text-fg">{a.server}</span> for {a.repo}, {fromWord(a.from)}, {new Date(a.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-xs text-fg-muted">Not you? Turn it off above and tell an admin.</p>
          </div>
        )}
        <p className="px-4 py-3 text-xs text-fg-muted" data-testid="own-mcp-never">
          Each server runs with your own settings and sign-ins on this {verb}; its keys never reach CoderHelm. Its command and address do only while a repository&rsquo;s server waits for your yes, so you can see them here. A run that used one says so on its page and in the pull request, since the cloud and the reviewer can&rsquo;t call it. The same switches in a terminal: <Code className="whitespace-nowrap">coderhelm settings mcp</Code>.
        </p>
      </div>
      {reviewed?.shown && (
        <McpReview
          key={reviewed.shown.look}
          server={reviewed}
          shown={reviewed.shown}
          verb={verb}
          saving={saving}
          onApprove={() => {
            setReview("");
            save(reviewed, true);
          }}
          onClose={() => setReview("")}
        />
      )}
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
            const sent = d.on && yesOnItsWay(srv, choices, repos);
            const leftOut = d.on && !sent ? (srv.left_out ?? "") : "";
            const review = d.on && !sent && !!srv.shown;
            // A yes from here holds for what the machine listed: a newer listing needs a new one.
            const newer = !!leftOut && !srv.shown && !!srv.look && srv.look !== choiceFor(srv, choices, repos)?.look;
            const more = d.on ? [onWhy(srv, d.chosen), stateWord(srv)].filter(Boolean).join(". ") : "";
            const line = rowLine(srv, d.on && !leftOut && !review, d.chosen && d.on);
            return (
              <ServerRow key={serverKey(srv)} name={shownName(srv)} line={line} on={d.on} disabled={!!refused || saving} onChange={(v) => choose(srv, v)}>
                {sent ? (
                  `You approved it; this ${verb} takes your yes at its next check.`
                ) : review ? (
                  <>
                    <span className="font-medium text-fg">On, but runs leave it out:</span> {srv.shown?.changes?.length ? "it changed since you approved it." : "it waits for your yes."}{" "}
                    <button type="button" className={inLine} disabled={saving} onClick={() => choose(srv, true)}>
                      {srv.shown?.changes?.length ? "See what changed" : "See what it runs"}
                    </button>
                  </>
                ) : leftOut ? (
                  <>
                    <span className="font-medium text-fg">On, but runs leave it out:</span> {leftOutWhy(leftOut)}.{" "}
                    {newer ? (
                      <button type="button" className={inLine} disabled={saving} onClick={() => choose(srv, true)}>
                        Approve it as it is now
                      </button>
                    ) : (
                      leftOut.includes("coderhelm settings mcp on") && `To approve it as it is now, update your clone on this ${verb} and run:`
                    )}
                    {!newer && leftOut.includes("coderhelm settings mcp on") && (
                      <span className="mt-2 block">
                        <CopyLine command={approveCommand(srv)} wrap />
                      </span>
                    )}
                  </>
                ) : !d.on ? (
                  <>
                    <span className="font-medium text-fg">Off:</span> {d.why}.
                  </>
                ) : more ? (
                  `${more.charAt(0).toUpperCase()}${more.slice(1).replace(/\.$/, "")}.`
                ) : null}
                {asks && d.on && !d.chosen && srv.tools.some((t) => t.read_only) && (
                  <button type="button" className={inLine} disabled={saving} onClick={() => choose(srv, true)}>
                    Let its read only tools run
                  </button>
                )}
                {asks && d.on && d.chosen && (
                  <button type="button" className={inLine} disabled={saving} onClick={() => choose(srv, null)}>
                    Have each tool ask again
                  </button>
                )}
              </ServerRow>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** One server: its name, a line under it, and a second only when there is more to say or to choose. */
function ServerRow({ name, line, on, disabled, onChange, children }: { name: string; line: string; on: boolean; disabled: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  const id = useId();
  const more = Children.toArray(children).length > 0;
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 px-4 py-3 sm:gap-6" data-testid="own-mcp-server">
      <div className="min-w-0 flex-1">
        <label id={`${id}-name`} htmlFor={`${id}-switch`} className="text-sm font-medium text-fg">
          <span className="[overflow-wrap:anywhere]">{name}</span>
        </label>
        {line && (
          <p id={`${id}-line`} className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="own-mcp-line">
            {line}
          </p>
        )}
        {more && (
          <div id={`${id}-why`} className="mt-1 text-xs text-fg-secondary [overflow-wrap:anywhere]" data-testid="own-mcp-why">
            {children}
          </div>
        )}
      </div>
      <div className="shrink-0 pt-0.5">
        <Switch id={`${id}-switch`} labelledBy={`${id}-name`} describedBy={[line && `${id}-line`, more && `${id}-why`].filter(Boolean).join(" ") || undefined} checked={on} disabled={disabled} onChange={onChange} />
      </div>
    </div>
  );
}
