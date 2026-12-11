"use client";

// Open waits: every finished run still waiting on a conflict, a review, a
// person or a question, oldest first. Each says what it waits for, why,
// until when and what happens next. For admins.

import { useCallback, useEffect, useState } from "react";
import { api, type OpenWait, type WaitReplay } from "@/lib/api";
import { runHref } from "@/lib/links";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { List, ListEmpty, ListError, ListRow, ListSkeleton, formatDate, timeAgo } from "@/components/list";

export default function OpenWaitsPage() {
  return (
    <RoleGuard need="agent_settings">
      <WaitsPage />
    </RoleGuard>
  );
}

const shortRepo = (r: string) => r.split("/").pop() || r;

const iso = (secs: number) => (secs > 0 ? new Date(secs * 1000).toISOString() : "");

function untilWords(w: OpenWait): string {
  if (w.until <= 0) return "";
  return w.until * 1000 <= Date.now() ? "Past its deadline" : `Next step ${formatDate(w.until * 1000, { time: true })}`;
}

function WaitsPage() {
  const [waits, setWaits] = useState<OpenWait[] | null>(null);
  const [replay, setReplay] = useState<WaitReplay | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    setFailed(null);
    api
      .getOpenWaits()
      .then((r) => {
        if (!live) return;
        setWaits(r.waits);
        setReplay(r.replay ?? null);
      })
      .catch((e: unknown) => live && setFailed(e instanceof Error ? e.message : "Could not load"));
    return () => {
      live = false;
    };
  }, [attempt]);

  return (
    <Page>
      <PageHeader
        title="Open waits"
        lead="Finished runs still waiting on a conflict, a review, a person or a question. The longest waits come first, with what happens next."
      />
      <ReplayNote replay={replay} />
      <div className="mt-6" data-testid="open-waits">
        {failed ? (
          <ListError title="Could not load the open waits" onRetry={reload} details={failed} />
        ) : !waits ? (
          <ListSkeleton rows={4} label="Loading open waits" />
        ) : waits.length === 0 ? (
          <div data-testid="open-waits-empty">
            <ListEmpty title="Nothing is waiting">
              No finished run is waiting on a conflict, a review, a person or a question. One that does shows here with what happens next.
            </ListEmpty>
          </div>
        ) : (
          <List label="Open waits">
            {waits.map((w) => (
              <ListRow
                key={w.run_id}
                status={{ tone: w.until > 0 && w.until * 1000 <= Date.now() ? "waiting" : "neutral" }}
                title={w.title || "Untitled run"}
                titleText={w.title}
                href={runHref(w.run_id)}
                meta={[w.repo ? shortRepo(w.repo) : "", w.pr_number ? `#${w.pr_number}` : "", untilWords(w)]}
                summary={`${w.what}${w.why ? `. ${w.why}` : ""}. ${w.next}`}
                summaryTone="muted"
                time={timeAgo(iso(w.since))}
                testId="open-wait-row"
              />
            ))}
          </List>
        )}
      </div>
    </Page>
  );
}

/** What the last nightly replay of this install's own runs found. Nothing here leaves the install. */
function ReplayNote({ replay }: { replay: WaitReplay | null }) {
  if (!replay) {
    return (
      <p className="mt-4 text-sm text-fg-muted" data-testid="wait-replay-none">
        The nightly check has not run yet. It replays this install&apos;s own runs that waited past their deadline through the current rules and shows here whether any would still hang.
      </p>
    );
  }
  const when = formatDate(replay.at * 1000, { time: true });
  if (replay.hangs.length === 0) {
    return (
      <p className="mt-4 text-sm text-fg-muted" data-testid="wait-replay-ok">
        Nightly check, {when}: {replay.replayed === 0 ? "no run waited past its deadline." : `${replay.replayed} ${replay.replayed === 1 ? "run" : "runs"} that waited past ${replay.replayed === 1 ? "its" : "their"} deadline all end under the current rules.`}
      </p>
    );
  }
  return (
    <div className="mt-4" data-testid="wait-replay-hangs">
      <p className="text-sm">
        Nightly check, {when}: {replay.hangs.length} of {replay.replayed} {replay.replayed === 1 ? "run" : "runs"} that waited past {replay.replayed === 1 ? "its" : "their"} deadline would still hang under the current rules.
      </p>
      <List label="Runs that would still hang">
        {replay.hangs.map((h) => (
          <ListRow key={h.run_id} status={{ tone: "waiting" }} title={h.title || "Untitled run"} titleText={h.title} href={runHref(h.run_id)} summary={h.why} summaryTone="muted" testId="wait-replay-hang-row" />
        ))}
      </List>
    </div>
  );
}
