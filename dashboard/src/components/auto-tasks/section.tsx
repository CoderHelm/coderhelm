"use client";

// The team's tasks that start by themselves: the switch, each task with what
// it did last, and what its owner can do with it.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AutoTaskForm } from "@/components/auto-tasks/form";
import { Callout } from "@/components/callout";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { EmptyState } from "@/components/empty-state";
import { CheckIcon, MoreIcon, RepeatIcon, WarningIcon } from "@/components/icons";
import { ListError, ListSkeleton, Time } from "@/components/list";
import { Menu, type MenuAction } from "@/components/menu";
import { Modal, modalActions } from "@/components/modal";
import { Section, cardClass } from "@/components/page";
import { Code } from "@/components/settings";
import { Switch } from "@/components/settings/switch";
import { StatusPill } from "@/components/status-pill";
import { useToast } from "@/components/toast";
import { focusRing, linkButton, primaryButton, secondaryButton, smallSecondaryButton } from "@/components/ui";
import { triggerWords } from "@/lib/auto-task-words";
import { autoTasksApi, draftOfTask, newTaskDraft, type AutoCheck, type AutoEntry, type AutoTask, type AutoTaskDraft, type AutoTaskList } from "@/lib/auto-tasks";
import { runHref } from "@/lib/links";
import { startApi } from "@/lib/start-run";
import { ownTimeZone } from "@/lib/time-zones";

const said = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

const DID: Record<AutoEntry["did"], { label: string; tone: "success" | "neutral" | "error" }> = {
  started: { label: "Started", tone: "success" },
  skipped: { label: "Skipped", tone: "neutral" },
  refused: { label: "Didn't start", tone: "error" },
};

export function AutoTasksSection() {
  const { toast } = useToast();
  const asked = useSearchParams().get("task");
  const [data, setData] = useState<AutoTaskList | null>(null);
  const [error, setError] = useState("");
  const [repos, setRepos] = useState<string[]>([]);
  const [form, setForm] = useState<{ id: string | null; draft: AutoTaskDraft } | null>(null);
  const [hook, setHook] = useState<{ url: string; secret: string } | null>(null);
  const [switching, setSwitching] = useState(false);

  const load = useCallback(() => {
    autoTasksApi
      .list()
      .then((d) => {
        setData({ ...d, tasks: d.tasks ?? [] });
        setError("");
      })
      .catch((e) => setError(said(e, "The tasks couldn't be read.")));
  }, []);
  useEffect(load, [load]);
  const canCreate = !!data?.can_create;
  useEffect(() => {
    if (!canCreate) return;
    startApi
      .options()
      .then((o) => setRepos(o.repos.map((r) => r.repo)))
      .catch(() => {});
  }, [canCreate]);

  // A run's "Automatic task" link lands on its task.
  const loaded = !!data;
  useEffect(() => {
    if (loaded && asked) document.getElementById(`task-${asked}`)?.scrollIntoView({ block: "center" });
  }, [loaded, asked]);

  const saved = (r: { task: AutoTask; secret?: string }) => {
    if (r.secret && r.task.hook_url) setHook({ url: r.task.hook_url, secret: r.secret });
    load();
  };

  const setSwitch = async (on: boolean) => {
    setSwitching(true);
    try {
      await autoTasksApi.setSwitch(on);
      toast(on ? "Automatic tasks are on" : "Automatic tasks are off", "success");
      load();
    } catch (e) {
      toast(said(e, "That didn't go through. Try again."), "error");
    } finally {
      setSwitching(false);
    }
  };

  const open = () => setForm({ id: null, draft: newTaskDraft(ownTimeZone()) });
  const tasks = data?.tasks ?? [];
  return (
    <Section
      title="Tasks"
      description="Each one starts a run with its owner's permissions."
      actions={
        canCreate && tasks.length > 0 ? (
          <button type="button" className={primaryButton} onClick={open}>
            New task
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {error && !data && (
          <ListError title="The tasks could not be loaded" onRetry={load}>
            {error}
          </ListError>
        )}
        {!data && !error && <ListSkeleton rows={2} label="Loading tasks" />}
        {data && (
          <div className={`${cardClass} flex flex-wrap items-center justify-between gap-x-4 gap-y-2`} data-testid="auto-switch">
            <div className="min-w-0 flex-1 basis-56">
              <p id="auto-switch-label" className="text-sm font-medium text-fg">
                Let tasks start runs by themselves
              </p>
              <p className="text-sm text-fg-muted">
                {data.on
                  ? data.switched_by
                    ? `Turned on by ${data.switched_by}.`
                    : "On for the whole team."
                  : "Off for the whole team, so nothing starts by itself."}
              </p>
            </div>
            {data.can_switch ? <Switch checked={data.on} disabled={switching} labelledBy="auto-switch-label" onChange={(v) => void setSwitch(v)} /> : <p className="shrink-0 text-sm text-fg-muted">Only an admin can change this</p>}
          </div>
        )}
        {data && tasks.length === 0 && (
          <EmptyState
            icon={<RepeatIcon />}
            title="No automatic tasks yet"
            testId="auto-empty"
            action={
              canCreate ? (
                <button type="button" className={primaryButton} onClick={open}>
                  New task
                </button>
              ) : undefined
            }
          >
            Have CoderHelm do the same job every week, whenever an issue gets a label, or when your own system calls it.
          </EmptyState>
        )}
        {tasks.map((t) => (
          <TaskCard key={t.id} t={t} teamOn={!!data?.on} startOpen={asked === t.id} onEdit={() => setForm({ id: t.id, draft: draftOfTask(t) })} onSaved={saved} onChanged={load} />
        ))}
      </div>

      {form && (
        <AutoTaskForm
          open
          onOpenChange={(o) => !o && setForm(null)}
          initial={form.draft}
          editing={!!form.id}
          repos={repos}
          onSave={async (d) => {
            const r = form.id ? await autoTasksApi.update(form.id, d) : await autoTasksApi.create(d);
            setForm(null);
            if (!r.secret) toast(form.id ? "Task saved" : "Task saved, turned off", "success");
            saved(r);
          }}
        />
      )}
      <HookSecret made={hook} onClose={() => setHook(null)} />
    </Section>
  );
}

function TaskCard({ t, teamOn, startOpen, onEdit, onSaved, onChanged }: { t: AutoTask; teamOn: boolean; startOpen: boolean; onEdit: () => void; onSaved: (r: { task: AutoTask; secret?: string }) => void; onChanged: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState<AutoCheck[] | null>(null);
  const act = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast(said(e, "That didn't go through. Try again."), "error");
    } finally {
      setBusy(false);
    }
  };
  const status = t.on ? (teamOn ? { label: "On", tone: "success" as const } : { label: "Waiting for the team's switch", tone: "warning" as const }) : { label: "Off", tone: "neutral" as const };
  const canSwitch = t.mine || (t.can_stop && t.on);
  const more: MenuAction[] = [
    ...(t.mine ? [{ label: "Test", note: "Checks that it would start. Starts nothing.", disabled: busy, onSelect: () => void act(async () => setChecks((await autoTasksApi.check(t.id)).checks)) }] : []),
    ...(t.can_stop
      ? [
          {
            label: "Delete",
            danger: true,
            divider: t.mine,
            disabled: busy,
            onSelect: () =>
              void act(async () => {
                if ((await confirm({ title: `Delete ${t.name}?`, message: "The runs it started stay.", confirmLabel: "Delete", destructive: true })) !== "primary") return;
                await autoTasksApi.remove(t.id);
                onChanged();
              }),
          },
        ]
      : []),
  ];
  return (
    <section id={`task-${t.id}`} className={`${cardClass} space-y-3`} aria-label={t.name} data-testid="auto-task">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="flex flex-wrap items-center gap-2 text-section-title text-fg">
            <span className="min-w-0 wrap-anywhere">{t.name}</span>
            {(!canSwitch || (t.on && !teamOn)) && <StatusPill tone={status.tone}>{status.label}</StatusPill>}
          </h3>
          <p className="text-sm text-fg-secondary wrap-anywhere">{triggerWords(t)}</p>
          <p className="text-sm text-fg-muted wrap-anywhere">
            {t.repo} · {t.mine ? "yours" : `by ${t.owner_name}`} · {t.starts_today} of {t.per_day} runs today
            {t.next && teamOn ? ` · next ${t.next.label}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {canSwitch && (
            <Switch
              checked={t.on}
              disabled={busy}
              label={`Run ${t.name} by itself`}
              onChange={(on) =>
                void act(async () => {
                  await autoTasksApi.setOn(t.id, on);
                  onChanged();
                })
              }
            />
          )}
          {t.mine && (
            <button type="button" className={smallSecondaryButton} disabled={busy} onClick={onEdit}>
              Edit
            </button>
          )}
          {more.length > 0 && (
            <Menu
              label={`Actions for ${t.name}`}
              items={more}
              trigger={
                <button type="button" aria-label={`More actions for ${t.name}`} className={`inline-flex h-9 w-9 items-center justify-center rounded-lg text-fg-muted hover:bg-control hover:text-fg ${focusRing}`}>
                  <MoreIcon />
                </button>
              }
            />
          )}
        </div>
      </div>
      {t.off_why && (
        <Callout variant="warning" title="CoderHelm turned this off" live={false}>
          <p>{t.off_why}</p>
        </Callout>
      )}
      {t.hook_url && (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="auto-hook">
          <span className="min-w-0 wrap-anywhere">
            <Code>{t.hook_url}</Code>
          </span>
          <CopyButton text={t.hook_url} label="Copy address" variant="link" />
          {t.mine && (
            <button
              type="button"
              className={linkButton}
              disabled={busy}
              onClick={() =>
                act(async () => {
                  if ((await confirm({ title: "Make a new signing secret?", message: "The old one stops working at once.", confirmLabel: "Make a new secret", destructive: true })) !== "primary") return;
                  onSaved(await autoTasksApi.newSecret(t.id));
                })
              }
            >
              New secret
            </button>
          )}
          {t.secret_hint && <span className="text-fg-muted">Secret {t.secret_hint}</span>}
        </div>
      )}
      {checks && (
        <div className="space-y-2 rounded-lg border border-line px-4 py-3" role="status" data-testid="auto-checks">
          <p className="text-sm font-medium text-fg">{checks.every((c) => c.ok) ? "It would start. Nothing was started." : "It wouldn't start yet. Nothing was started."}</p>
          <ul className="space-y-1 text-sm">
            {checks.map((c) => (
              <li key={c.what} className="flex items-start gap-2">
                <span className={`mt-0.5 shrink-0 ${c.ok ? "text-good" : "text-warn"}`} aria-hidden="true">
                  {c.ok ? <CheckIcon /> : <WarningIcon />}
                </span>
                <span className="text-fg-secondary">
                  <span className="sr-only">{c.ok ? "Ready: " : "Not ready: "}</span>
                  {c.what}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={smallSecondaryButton}
            disabled={busy}
            onClick={() =>
              act(async () => {
                const { run } = await autoTasksApi.tryPlan(t.id);
                router.push(runHref(run.run_id));
              })
            }
          >
            Try it: write a plan only
          </button>
        </div>
      )}
      <div>
        <button type="button" className={linkButton} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide history" : "Show history"}
        </button>
        {!open && t.last && (
          <span className="ml-3 text-sm text-fg-muted">
            {DID[t.last.did].label} <Time iso={t.last.at} />
          </span>
        )}
        {open && <History id={t.id} />}
      </div>
    </section>
  );
}

function History({ id }: { id: string }) {
  const [rows, setRows] = useState<AutoEntry[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    autoTasksApi
      .history(id)
      .then((r) => setRows(r.history))
      .catch((e) => setError(said(e, "The history couldn't be read.")));
  }, [id]);
  if (error) return <p className="mt-2 text-sm text-bad">{error}</p>;
  if (!rows) return <p className="mt-2 text-sm text-fg-muted">Loading history</p>;
  if (!rows.length) return <p className="mt-2 text-sm text-fg-muted">It hasn&apos;t started anything yet.</p>;
  return (
    <ul className="mt-2 divide-y divide-line" aria-label="History" data-testid="auto-history">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
          <StatusPill tone={DID[r.did].tone}>{DID[r.did].label}</StatusPill>
          <Time iso={r.at} className="text-fg-muted" />
          {/^https:\/\//.test(r.link) ? (
            <a href={r.link} target="_blank" rel="noopener noreferrer" className={linkButton}>
              {r.label}
            </a>
          ) : (
            <span className="min-w-0 text-fg-secondary wrap-anywhere">{r.label}</span>
          )}
          {r.run_id && (
            <Link href={runHref(r.run_id)} className={linkButton}>
              Open the run
            </Link>
          )}
          {r.why && <span className="w-full text-fg-muted">{r.why}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The address and secret of a task a signed call starts. The secret shows this once. */
function HookSecret({ made, onClose }: { made: { url: string; secret: string } | null; onClose: () => void }) {
  return (
    <Modal
      open={!!made}
      onOpenChange={(o) => !o && onClose()}
      title="Call this address to start the task"
      testId="auto-secret"
      footer={
        <div className={modalActions}>
          <a href="https://docs.coderhelm.com/concepts/automatic-tasks/" target="_blank" rel="noopener noreferrer" className={secondaryButton}>
            How to sign a call
          </a>
          <button type="button" className={primaryButton} onClick={onClose}>
            Done
          </button>
        </div>
      }
    >
      {made && (
        <div className="space-y-4">
          <Callout variant="warning" title="Copy the signing secret now">
            <p>CoderHelm won&apos;t show it again. If you lose it, make a new one on the task.</p>
          </Callout>
          {[
            { label: "Address", value: made.url },
            { label: "Signing secret", value: made.secret },
          ].map((x) => (
            <div key={x.label} className="space-y-1">
              <p className="text-sm font-medium text-fg">{x.label}</p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <span className="min-w-0 sm:flex-1 wrap-anywhere">
                  <Code className="block px-2 py-1.5">{x.value}</Code>
                </span>
                <CopyButton text={x.value} label={`Copy ${x.label.toLowerCase()}`} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
