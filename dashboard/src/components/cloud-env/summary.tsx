"use client";

// The setup in a few lines: what it holds, where it was read from, what runs
// use now, and what saving would change.

import type { ReactNode } from "react";
import { BuildReport, buildLook } from "@/components/cloud-env/build";
import { Callout } from "@/components/callout";
import { Disclosure } from "@/components/disclosure";
import { StatusText, Time } from "@/components/list";
import { cardClass } from "@/components/page";
import { SERVICE_NAMES, envSummary, isEmpty, reasonText, type CloudEnv, type CloudEnvView, type EnvProposal } from "@/lib/cloud-env";

const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function EnvSummary({ view, env, dirty, proposal, actions }: { view: CloudEnvView; env: CloudEnv; dirty: boolean; proposal: EnvProposal | null; actions?: ReactNode }) {
  const machine = env.size ?? view.default?.size ?? "medium";
  const read = view.saved ? null : proposal;
  const last = view.builds?.find((b) => !b.trial);
  const team = !!view.default && !isEmpty(view.default);
  const on = !!view.saved || team;
  const now = view.in_use;
  return (
    <div className={`${cardClass} space-y-3`} data-testid="cloud-env-summary">
      <div>
        <p className="text-base font-medium text-fg-strong">
          {isEmpty(env) ? (view.repo ? "No setup found or saved" : "No default is set") : `${envSummary({ ...env, size: null })}${envSummary({ ...env, size: null }) && ", "}${machine} machine`}
        </p>
        {view.repo ? (
          <div className="mt-1 max-w-prose space-y-1 text-sm text-fg-muted">
            <p>{usedNow(view, env, on, team)}</p>
            {onSave(view, env, dirty, team) && <p>{onSave(view, env, dirty, team)}</p>}
          </div>
        ) : (
          <p className="mt-1 max-w-prose text-sm text-fg-muted">
            {dirty ? "Not saved yet. " : ""}Each repository picks up a saved default with its next run.
          </p>
        )}
        {on && now && (
          <p className="mt-1 text-xs text-fg-muted">
            Built <Time iso={now.at} /> from <span className="text-data">{now.commit.slice(0, 7)}</span>. CoderHelm builds it again when your lock files change.
          </p>
        )}
      </div>
      {read && read.reasons.length > 0 && (
        <Disclosure
          summary={
            <span className="min-w-0 wrap-anywhere">
              Read from {listed([...new Set(read.reasons.map((r) => r.from))])}
            </span>
          }
        >
          <ul className="space-y-1">
            {read.reasons.map((r, i) => (
              <li key={i}>
                <span className="text-fg">{reasonText(r.what)}</span> from <span className="wrap-anywhere font-mono text-xs">{r.from}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      {read && read.left_out.length > 0 && (
        <p className="max-w-prose text-sm text-fg-muted">
          Not included: {listed(read.left_out.map((r) => `${r.what} (${r.from})`))}. CoderHelm runs Postgres, MySQL and Redis itself. Start anything else in a setup step.
        </p>
      )}
      {on && last && last.stage === "failed" && (
        <Callout variant="warning" live={false} title={now ? "The last build failed, so runs keep the one that worked" : "The last build failed"}>
          <BuildReport build={last} />
        </Callout>
      )}
      {on && last && last.stage !== "failed" && (
        <Disclosure
          summary={
            <span className="flex flex-wrap items-center gap-2">
              Last build <StatusText look={buildLook(last)} />
            </span>
          }
        >
          <BuildReport build={last} />
        </Disclosure>
      )}
      {actions}
    </div>
  );
}

/** What runs use at this moment. */
function usedNow(view: CloudEnvView, env: CloudEnv, on: boolean, team: boolean): string {
  if (!on) return "Runs copy your CI job now. Services such as Postgres start only once an environment is saved.";
  const now = view.in_use;
  if (now) {
    if (view.saved && JSON.stringify(now.env) === JSON.stringify(env)) return "Runs use this now.";
    return `Runs ${view.saved ? "now use" : "use the team's default now"}: ${envSummary(now.env)}.`;
  }
  const last = view.builds?.find((b) => !b.trial);
  const what = view.saved ? "this" : team ? "the team's default" : "this";
  return last && !last.over ? `Runs copy your CI job until ${what} is built.` : `Runs copy your CI job until a build of ${what} works.`;
}

/** What saving would change; nothing to say when there is nothing to save. */
function onSave(view: CloudEnvView, env: CloudEnv, dirty: boolean, team: boolean): string {
  if (view.saved) return dirty ? "Not saved yet. Runs change once you save and a build works." : "";
  if (isEmpty(env)) return "";
  const services = listed(env.services.map((s) => SERVICE_NAMES[s.kind]));
  return `Save this and, once it is built, runs start with it already set up${services ? ` and ${services} running` : ""}${team ? ", on top of the team's default" : ""}.`;
}
