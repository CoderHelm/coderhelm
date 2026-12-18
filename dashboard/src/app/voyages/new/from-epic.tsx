"use client";

// A voyage CoderHelm brought in from one of the team's open Jira epics
// ("Bring Jira epics into Voyages"): the epic's issues are its items, kept
// in step with Jira both ways. Nothing was made and nothing runs until a
// person presses Start; then it runs like any voyage.

import { useState } from "react";
import { Callout } from "@/components/callout";
import { Page, PageHeader } from "@/components/page";
import { useToast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import { issuesText } from "@/lib/jira-epics";
import { voyagesApi, type EpicSync, type Voyage } from "@/lib/voyages";
import { Breakdown, type BreakdownTab } from "../breakdown/breakdown";
import { EpicSyncCard } from "../detail/epic-sync";
import { Pill } from "../parts";
import { problemText } from "./shared";

export function FromEpic({ voyage: v, tab, onChange, onStarted }: { voyage: Voyage; tab: BreakdownTab; onChange: (v: Voyage) => void; onStarted: (v: Voyage) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { toast } = useToast();
  const key = v.settings.tracker?.jira_epic ?? v.from_jira_epic ?? "";
  const open = (v.items ?? []).filter((i) => !["dropped", "merged", "draft"].includes(i.state ?? "")).length;
  const children = v.sync?.children ?? (v.items ?? []).length;

  const start = async () => {
    setBusy("start");
    setProblem(null);
    try {
      const next = await voyagesApi.startVoyage(v.id, { note: null });
      toast("Started. Items run in order from now.");
      onStarted(next);
    } catch (e) {
      setProblem(problemText(e, "The voyage didn't start. Try again."));
    } finally {
      setBusy(null);
    }
  };
  const sync = async (body: EpicSync, done: string) => {
    setBusy("epic");
    try {
      onChange(await voyagesApi.syncVoyageEpic(v.id, body));
      toast(done);
      return true;
    } catch (e) {
      toast(problemText(e, "That didn't reach Jira. Try again."), "error");
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page testId="new-voyage">
      <PageHeader
        eyebrow={`From Jira · ${key}`}
        title={v.title}
        crumb={false}
        status={<Pill tone="muted" testId="voyage-health">Not started</Pill>}
        lead={`${issuesText(children)} from the Jira epic ${key}, kept in step with Jira. Nothing runs until you start it; then ${open === 1 ? "its open item runs" : `its ${open} open items run`} in order.`}
        actions={
          <button type="button" onClick={() => void start()} disabled={!!busy || open === 0} className={`${buttonClass("primary", "md")} whitespace-nowrap`} data-testid="start-voyage">
            {busy === "start" ? "Starting…" : "Start voyage"}
          </button>
        }
      />
      {problem && (
        <div className="mt-6">
          <Callout variant="error" title="The voyage didn't start" testId="start-problem">
            <p className="text-fg-secondary">{problem}</p>
          </Callout>
        </div>
      )}
      {open === 0 && (
        <div className="mt-6">
          <Callout variant="info" title="Nothing to run yet">
            <p className="text-fg-secondary">The epic has no open issues. Add one in Jira and it shows here.</p>
          </Callout>
        </div>
      )}
      <Breakdown voyage={v} tab={tab} onChange={onChange} railTop={<EpicSyncCard v={v} act={sync} busy={busy} />} />
    </Page>
  );
}
