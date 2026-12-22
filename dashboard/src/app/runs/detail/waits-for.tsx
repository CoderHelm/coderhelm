"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLinkIcon } from "@/components/icons";
import { RunStatusBadge } from "@/components/run-status";
import { focusRing } from "@/components/ui";
import { api, type RunListItem } from "@/lib/api";
import { prUrl, runHref, ticketUrl } from "@/lib/links";
import { useJiraSite } from "@/lib/use-jira-site";
import type { ChangeRef } from "@/lib/run-ending";

// What a run waits for: each ticket with its pull request and where that work
// is now, read from the team's own runs. A pull request CoderHelm didn't open
// is a link without a status: nothing here knows it.

const keyOf = (c: ChangeRef) => `${c.ticket ?? ""}|${c.repo ?? ""}#${c.pr ?? ""}`;

/** The newest run on this change, if CoderHelm works on it. */
function runOf(c: ChangeRef, runs: RunListItem[]): RunListItem | undefined {
  return runs.find((r) => (c.ticket ? r.ticket_id === c.ticket : !!c.pr && r.pr_number === c.pr && (!c.repo || r.repo === c.repo)));
}

export function WaitsForList({ changes }: { changes: ChangeRef[] }) {
  const jiraSite = useJiraSite();
  const [found, setFound] = useState<Record<string, RunListItem | undefined>>({});
  const keys = changes.map(keyOf).join(" ");
  useEffect(() => {
    let on = true;
    for (const c of changes) {
      const q = c.ticket ?? (c.pr ? `#${c.pr}` : "");
      if (!q) continue;
      // Without an answer the row still names the change and links to it.
      api.listRuns(undefined, { q }).then((r) => on && setFound((f) => ({ ...f, [keyOf(c)]: runOf(c, r.runs ?? []) })), () => {});
    }
    return () => {
      on = false;
    };
    // `changes` is read through `keys`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  if (changes.length === 0) return null;
  const link = `rounded underline decoration-line-emphasis underline-offset-4 hover:text-fg hover:decoration-fg-muted ${focusRing}`;
  return (
    <ul className="mt-2 max-w-3xl divide-y divide-line rounded-md border border-line bg-surface" aria-label="What this run waits for" data-testid="waits-for">
      {changes.map((c) => {
        const run = found[keyOf(c)];
        const pr = c.pr ?? run?.pr_number;
        const url = prUrl(c.repo, c.pr) ?? run?.pr_url;
        const name = c.ticket ?? run?.ticket_id;
        const words = [name, run?.title].filter(Boolean).join(" · ");
        return (
          <li key={keyOf(c)} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm sm:flex-nowrap" data-testid="waits-for-row">
            {words && (
              <span className="min-w-0 text-fg [overflow-wrap:anywhere]">
                {run ? (
                  <Link href={runHref(run.run_id)} className={link}>
                    {words}
                  </Link>
                ) : ticketUrl(c.ticket, jiraSite) ? (
                  <a href={ticketUrl(c.ticket, jiraSite) ?? undefined} target="_blank" rel="noopener noreferrer" className={link}>
                    {words}
                  </a>
                ) : (
                  words
                )}
              </span>
            )}
            {pr && url ? (
              <a href={url} target="_blank" rel="noopener noreferrer" className={`inline-flex shrink-0 items-center gap-1 text-fg-secondary ${link}`}>
                Pull request #{pr}
                <ExternalLinkIcon />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              run && <span className="text-fg-muted">No pull request yet</span>
            )}
            {run && (
              <span className="shrink-0 sm:ml-auto">
                <RunStatusBadge status={run.status} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
