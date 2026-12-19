"use client";

// Settings, Local runs, "Where work runs": one row per kind of work CoderHelm
// starts, each running in CoderHelm's cloud, on the assignee's machine (for
// kinds with an assignee), or on one machine of the team. A machine can be
// picked only for the kinds its owner allows on it ("Run team work here" on
// Your machine): it uses their own Claude plan. Saved on its own.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Callout } from "@/components/callout";
import { Select } from "@/components/select";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  choiceOf,
  KIND_HELP,
  KIND_LABEL,
  optionsFor,
  rowsToSave,
  WORK_KINDS,
  type Choice,
  type WorkKind,
  type WorkRoutes,
} from "@/lib/team-work";
import { teamWorkApi } from "@/lib/team-work-api";

type Choices = Record<WorkKind, Choice>;

function choicesOf(v: WorkRoutes): Choices {
  const out = {} as Choices;
  for (const k of WORK_KINDS) {
    const r = v.rows.find((x) => x.kind === k);
    out[k] = r ? choiceOf(r) : k === "assigned" || k === "voyage" ? "assignee" : "cloud";
  }
  return out;
}

export function WhereWorkRunsSection({ edit }: { edit: boolean }) {
  const { toast } = useToast();
  const [view, setView] = useState<WorkRoutes | null>(null);
  const [failed, setFailed] = useState(false);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const v = await teamWorkApi.get();
      setView(v);
      setChoices(choicesOf(v));
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const saved = useMemo(() => (view ? choicesOf(view) : null), [view]);
  const dirty = !!choices && !!saved && WORK_KINDS.some((k) => choices[k] !== saved[k]);
  const allowing = (view?.machines ?? []).filter((m) => m.team_work.length > 0).length;

  const save = async () => {
    if (!choices) return;
    setSaving(true);
    setProblem(null);
    try {
      const v = await teamWorkApi.save(rowsToSave(choices));
      setView(v);
      setChoices(choicesOf(v));
      toast("Where work runs saved", "success");
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : "Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="where-work-runs" aria-labelledby="where-work-runs-heading" className="min-w-0 scroll-mt-6" data-testid="where-work-runs">
      <h2 id="where-work-runs-heading" className="text-sm font-semibold text-fg">Where work runs</h2>
      <p className="mt-1 max-w-prose text-sm text-fg-muted">
        For each kind of work, where CoderHelm runs it. A machine can be picked only for the kinds its owner allows on it, since it uses their Claude plan. When it can&rsquo;t take a run (offline, busy, paused, or without the repo), the run goes to CoderHelm&rsquo;s cloud and says why.
      </p>
      {failed ? (
        <div className="mt-3">
          <Callout variant="warning" title="Where work runs couldn't be read" actions={<button type="button" className={buttonClass("secondary", "sm")} onClick={() => void load()}>Try again</button>} />
        </div>
      ) : !view || !choices ? (
        <Skeleton className="mt-3 h-72 w-full rounded-lg" />
      ) : (
        <>
          <div className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {WORK_KINDS.map((k) => {
              const row = view.rows.find((r) => r.kind === k);
              const labelId = `wwr-${k}`;
              return (
                <div key={k} className="flex min-w-0 flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6" data-testid={`wwr-row-${k}`}>
                  <div className="min-w-0">
                    <p id={labelId} className="text-sm font-medium text-fg">{KIND_LABEL[k]}</p>
                    <p className="text-sm text-fg-muted">{KIND_HELP[k]}</p>
                    {row?.problem && <p className="mt-1 text-sm text-warn" data-testid={`wwr-problem-${k}`}>{row.problem}</p>}
                    {row && !row.default && row.set_by && choices[k] === choiceOf(row) && (
                      <p className="mt-0.5 text-xs text-fg-muted">Chosen by {row.set_by}</p>
                    )}
                  </div>
                  <Select<Choice>
                    aria-labelledby={labelId}
                    value={choices[k]}
                    onChange={(v) => setChoices({ ...choices, [k]: v })}
                    options={optionsFor(k, view.machines)}
                    disabled={!edit}
                    className="w-full sm:w-72"
                    data-testid={`wwr-choice-${k}`}
                  />
                </div>
              );
            })}
          </div>
          {allowing === 0 && (
            <p className="mt-2 max-w-prose text-sm text-fg-muted" data-testid="wwr-no-machines">
              No one allows team work on a machine yet. Each person allows it for their own machine in coderhelm setup, or in Your machine under Run team work here.
            </p>
          )}
          {problem && <p className="mt-2 text-sm text-bad" role="alert">{problem}</p>}
          {edit && (
            <div className="mt-3 flex items-center gap-3">
              <button type="button" className={buttonClass("primary", "md")} disabled={!dirty || saving} onClick={() => void save()} data-testid="wwr-save">
                {saving ? "Saving…" : "Save where work runs"}
              </button>
              {dirty && (
                <button type="button" className={buttonClass("ghost", "md")} onClick={() => setChoices(saved)}>Undo</button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
