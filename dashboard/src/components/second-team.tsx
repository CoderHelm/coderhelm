"use client";

import { useEffect, useState } from "react";
import { api, ApiError, type GithubTeamChoice, type TeamInfo } from "@/lib/api";
import { GitHubIcon } from "./icons";
import { Modal } from "./modal";
import { Problem } from "./problem";
import { Skeleton } from "./skeleton";
import { linkButton, primaryButton, secondaryButton } from "./ui";
import { githubAppUrl } from "@/lib/runtime-config";

/** A team's square with its initial, as in the team menu. */
export function TeamTile({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      data-initial={name.charAt(0).toUpperCase()}
      className={`${size === "sm" ? "h-6 w-6" : "h-9 w-9"} flex shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-blue-500 to-blue-700 text-xs font-semibold text-fg-strong before:content-[attr(data-initial)]`}
    />
  );
}

/** Over the whole page while another team opens, so nothing of the last one is left to press. */
export function OpeningTeam({ name }: { name: string }) {
  return (
    <div role="status" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-canvas px-6 text-center" data-testid="opening-team">
      <TeamTile name={name} />
      <p className="max-w-full text-base font-medium text-fg [overflow-wrap:anywhere]">Opening {name}…</p>
    </div>
  );
}

const repoCount = (n: number) => `${n} ${n === 1 ? "repository" : "repositories"}`;

/**
 * Back from GitHub with an account this team doesn't use. Where it goes is
 * the server's word (a choice kept for this person and session, used once);
 * nothing here names an installation or a team to it.
 */
export function SecondTeamDialog({ onClose, onOpen }: { onClose: () => void; onOpen: (team: TeamInfo | { team_id: string; org: string }, created: boolean) => Promise<void> }) {
  const [choice, setChoice] = useState<GithubTeamChoice | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Made, whatever happens next: opening it again never makes another.
  const [made, setMade] = useState<{ team_id: string; org: string } | null>(null);

  useEffect(() => {
    let live = true;
    api
      .githubTeamChoice()
      .then((c) => live && setChoice(c))
      .catch((e) => live && setProblem(e instanceof ApiError && e.status === 404 ? "It took too long" : "Couldn't read what GitHub sent back"));
    return () => {
      live = false;
    };
  }, []);

  const go = async () => {
    if (!choice || busy) return;
    setBusy(true);
    setProblem(null);
    let team = made;
    try {
      if (choice.kind === "yours") return await onOpen(choice.team, false);
      team ??= await api.createGithubTeam();
      setMade(team);
      await onOpen(team, true);
    } catch (e) {
      setBusy(false);
      const said = e instanceof ApiError && e.message ? e.message : null;
      setProblem(team || choice.kind === "yours" ? "It couldn't be opened just now. Try again." : said ?? "Nothing was created. Try again.");
    }
  };

  const yours = choice?.kind === "yours";
  const title = made ? `Your team for ${made.org}` : !choice ? (problem ? "The account wasn't connected" : "Checking with GitHub…") : yours ? `${choice.account} already has a team` : `Create a team for ${choice.account}?`;
  return (
    <Modal
      open
      sheet
      wide="md"
      onOpenChange={(o) => !o && !busy && onClose()}
      title={title}
      description={!choice ? undefined : yours ? "You're in it. Switch to work on its repositories." : `${choice.current_team} stays exactly as it is.`}
      testId="second-team"
      initialFocus="[data-not-now]"
      footer={
        <>
          <button type="button" data-not-now className={secondaryButton} disabled={busy} onClick={onClose}>
            {choice ? "Not now" : "Close"}
          </button>
          {choice && (
            <button type="button" className={primaryButton} disabled={busy} onClick={go}>
              {choice.kind === "yours" ? (busy ? "Switching…" : `Switch to ${choice.team.org}`) : made ? (busy ? "Opening…" : `Open ${made.org}`) : busy ? "Creating…" : "Create team"}
            </button>
          )}
        </>
      }
    >
      {yours && !problem ? null : (
      <div className="space-y-4">
        {problem && <Problem title={made ? "The team was created" : yours ? "You're still in your current team" : choice ? "The team wasn't created" : problem}>{choice ? problem : "Nothing was created. Press Connect another account to start again."}</Problem>}
        {!choice && !problem && <Skeleton className="h-32 w-full" />}
        {choice?.kind === "new_team" && !made && (
          <>
            <div className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-inset p-3">
              <TeamTile name={choice.account} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg [overflow-wrap:anywhere]">{choice.account}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm text-fg-muted">
                  <span aria-hidden="true" className="shrink-0 [&_svg]:h-3.5 [&_svg]:w-3.5">
                    <GitHubIcon />
                  </span>
                  {[choice.account_type === "Organization" ? "Organization" : "Personal", choice.repositories == null ? null : repoCount(choice.repositories)].filter(Boolean).join(", ")}
                </p>
              </div>
            </div>
            <dl className="divide-y divide-line text-sm">
              {[
                ["People", "Only you. Others need an invite."],
                ["Repositories", "All off until you turn them on."],
                ["Settings", `Starts fresh. Nothing is copied from ${choice.current_team}.`],
                ["Plan", "Its own, starting on Free."],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-4 py-2.5 first:pt-0 last:pb-0">
                  <dt className="w-28 shrink-0 text-fg-muted">{k}</dt>
                  <dd className="min-w-0 text-fg [overflow-wrap:anywhere]">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-fg-muted">
              Not this account?{" "}
              <a href={githubAppUrl({ state: "another" })} className={linkButton}>
                Choose another on GitHub
              </a>
            </p>
          </>
        )}
      </div>
      )}
    </Modal>
  );
}
