"use client";

// What a machine sent back about a CI fix round, on the run page: the
// reproduction's steps while it runs, the Evidence panel after (with its
// trust pill), why a check can't run on a laptop, and the two environments
// side by side when the machine's pass and CI disagree. A laptop's result
// is a note for people, never a pass.

import type { ReactNode } from "react";
import { CodeBlock } from "@/components/code-block";
import { CheckIcon } from "@/components/icons";
import { Code } from "@/components/settings";
import { Ico, Pill, WhereChip } from "@/components/local/parts";
import { machineInText, machineLabel, type LocalRunDetail, type LocalRunView } from "@/lib/local-run-view";
import {
  differsRows, envLine, failedLine, needsLine, plural, recordedBy, reproCommand, reproOf, skipWords, toolName, trustPill, verdictWords,
  type EvidenceRound, type ReproBrief, type RunResult, type StoredItem,
} from "@/lib/local-evidence";

function machineOf(d: LocalRunDetail): string {
  return machineInText(d);
}

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([k, v]) => (
        <div key={k} className="grid min-w-0 gap-1 py-2.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-xs text-fg-muted sm:pt-0.5">{k}</dt>
          <dd className="min-w-0 text-sm text-fg [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Small({ children }: { children: ReactNode }) {
  return <span className="mt-0.5 block text-xs text-fg-muted">{children}</span>;
}

function Mono({ children }: { children: ReactNode }) {
  return <Code>{children}</Code>;
}

function Panel({ title, pill, children, foot, testId }: { title: string; pill?: ReactNode; children: ReactNode; foot?: ReactNode; testId: string }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" aria-label={title} data-testid={testId}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-raised px-4 py-3">
        <h2 className="min-w-0 text-sm font-semibold text-fg">{title}</h2>
        {pill && <span className="ml-auto">{pill}</span>}
      </div>
      <div className="px-4 py-1">{children}</div>
      {foot && <p className="border-t border-line px-4 py-2.5 text-xs text-fg-muted">{foot}</p>}
    </section>
  );
}

/** The steps of a CI fix round that reproduces the failing check first, ticked off as the machine reports. */
export function ReproProgress({ d, v }: { d: LocalRunDetail; v: LocalRunView }) {
  const r = d.repro;
  if (!r || !v.progress) return null;
  const mac = machineOf(d);
  const step = r.failing_step?.name ?? "the failing step";
  const tests = r.failing_tests?.length ?? 0;
  const tools = Object.entries(r.tool_versions ?? {}).map(([k, val]) => `${toolName(k)} ${val.replace(/^the job: /, "").replace(/^from ([^:]+): (.*)$/, "$2 from $1").replace(/^packageManager: [a-z]+@/, "")}`);
  const t = d.last_tests;
  const reproduced = !!t;
  const failing = !!t && t.failed > 0;
  const steps: { title: string; sub?: ReactNode; state: "done" | "cur" | "next"; place: "local" | "cloud" }[] = [
    { title: "Read the failure", sub: `Job ${r.check || r.job}, step ${step}. ${tests ? `${plural(tests, "test")} named.` : "The log names no test."}`, state: "done", place: "cloud" },
    { title: "Matched the job's setup", sub: tools.length ? `${tools.join(", ")}.` : "Versions as on this machine.", state: "done", place: "local" },
    {
      title: "Reproduced it",
      sub: (
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <Mono>{reproCommand(r)}</Mono>
          {t && <span>{t.failed ? `failed: ${t.failed} of ${t.passed + t.failed}` : `passed: ${t.passed} of ${t.passed}`}</span>}
        </span>
      ),
      state: reproduced ? "done" : "cur",
      place: "local",
    },
    { title: "Fixing", sub: d.activity, state: reproduced && failing ? "cur" : reproduced ? "done" : "next", place: "local" },
    { title: "Run the failing tests again, then the job's other steps", state: reproduced && !failing ? "cur" : "next", place: "local" },
  ];
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface" aria-label={v.progress.title} data-testid="local-repro-progress">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-t-lg border-b border-line bg-raised px-4 py-3">
        <h2 className="min-w-0 text-sm font-semibold text-fg">{v.progress.title}</h2>
        <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-fg-muted">{v.progress.right}</span>
      </div>
      <ol className="min-w-0 px-4 py-3" aria-label="Reproducing the check">
        {steps.map((s) => (
          <li key={s.title} className="flex min-w-0 items-start gap-3 py-2">
            {s.state === "done" ? (
              <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-good-soft text-good"><Ico size="h-3 w-3"><CheckIcon /></Ico></span>
            ) : s.state === "cur" ? (
              <span aria-hidden="true" className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-info-line bg-info-soft">
                <span className="h-2 w-2 rounded-full bg-info-solid animate-pulse [animation-duration:2s] motion-reduce:animate-none" />
              </span>
            ) : (
              <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full border border-line-emphasis" />
            )}
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${s.state === "cur" ? "font-medium text-fg-strong" : s.state === "done" ? "text-fg" : "text-fg-muted"}`}>
                <span className="sr-only">{s.state === "done" ? "Done: " : s.state === "cur" ? "Now: " : "Not started: "}</span>
                {s.title}
              </p>
              {s.sub && s.state !== "next" && <div className="mt-0.5 text-xs text-fg-muted">{s.sub}</div>}
            </div>
            {s.state !== "next" && (
              <span className="ml-auto hidden shrink-0 sm:inline-flex">
                <WhereChip place={s.place} label={s.place === "local" ? machineLabel(d) : "CoderHelm"} />
              </span>
            )}
          </li>
        ))}
      </ol>
      <div className="border-t border-line px-4 py-2.5 text-xs text-fg-muted" aria-live="polite">{v.progress.foot.text}</div>
    </section>
  );
}

function tail(cmd: string, r: RunResult, label?: string): string {
  return `$ ${cmd}${label ? `   (${label})` : ""}\n${r.tail ? `${r.tail}\n` : ""}exit ${r.exit} · ${(r.ms / 1000).toFixed(1)} s`;
}

function ItemRows({ s, round, commit, mac }: { s: StoredItem; round: number; commit?: string; mac: string }) {
  const it = s.item;
  const cmd = it.command ?? "";
  const rows: [string, ReactNode][] = [];
  if (it.kind === "ci_repro") {
    rows.push(["Check", `${it.check}${it.step ? `, step ${it.step}` : ""}`]);
    if (it.before) {
      rows.push(["Before the fix", <><Mono>{cmd}</Mono><Small>{failedLine(it.before)}{it.before.failed > 0 ? ", the same test as CI" : ""}</Small></>]);
    }
    if (it.runs?.length) {
      const p = it.runs.filter((x) => x.exit === 0 && x.failed === 0).length + (it.before && it.before.exit === 0 && it.before.failed === 0 ? 1 : 0);
      rows.push(["Run again", `Passed ${p} of ${it.runs.length + (it.before ? 1 : 0)} times on ${mac}`]);
    }
    if (it.after) {
      rows.push(["After the fix", <>{`Same command: ${failedLine(it.after)}`}{it.full_step && <Small>{`Then the job's full step: exit ${it.full_step.exit}, ${it.full_step.passed.toLocaleString("en-US")} passed`}</Small>}</>]);
    } else if (it.full_step) {
      rows.push(["What runs here", <>{`The build step: exit ${it.full_step.exit}`}</>]);
    }
    if (it.verdict === "couldnt_run" && it.reason) rows.push(["Why", it.reason]);
    const skipped = it.skipped ?? [];
    if (skipped.length) rows.push(["Skipped", skipped.map((k) => `${k.step} (needs ${skipWords(k)})`).join("; ")]);
  } else if (it.kind === "query_summary" && it.query) {
    const q = it.query;
    rows.push(["Query", <><Mono key="q">{q.shape}</Mono><Small>Values are taken out; no row is ever sent.</Small></>]);
    rows.push(["Answer", `${q.rows.toLocaleString("en-US")} ${q.rows === 1 ? "row" : "rows"} in ${q.ms} ms${q.columns.length ? `; ${q.columns.map((c) => `${c.name} (${c.type})`).join(", ")}` : ""}`]);
  } else if (it.result) {
    rows.push(["Command", <Mono key="c">{cmd}</Mono>]);
    rows.push(["Result", failedLine(it.result)]);
  }
  if (it.versions?.length) rows.push(["Versions", it.versions.map((x) => (x.have ? `${toolName(x.tool)} ${x.have} here, ${x.wanted} in the job` : `${toolName(x.tool)} isn't on this machine; the job uses ${x.wanted}`)).join("; ")]);
  const env = envLine(it.env);
  if (env) rows.push(["Ran with", env]);
  rows.push(["Recorded by", <>{recordedBy(s.trust)}<Small>{`Tied to round ${round}${commit ? ` and commit ${commit}` : ""}`}{s.earlier_version ? ". For an earlier version of the change" : ""}</Small></>]);
  return <Rows rows={rows} />;
}

/** One round's evidence: what the machine recorded, with where it came from. */
export function EvidencePanel({ d, e }: { d: LocalRunDetail; e: EvidenceRound }) {
  const mac = machineOf(d);
  // Local services have their own panel; this one is for test results.
  const main = reproOf(e) ?? e.items.filter((i) => i.item.kind !== "services").pop();
  if (!main) return null;
  const it = main.item;
  const pill = trustPill(main.trust, mac);
  const title =
    it.kind === "ci_repro"
      ? verdictWords(it.verdict, it.reason)
      : it.kind === "query_summary"
        ? `Queried a dev database on ${mac}`
        : it.result && it.result.exit === 0
          ? "Passed locally"
          : "Failed locally";
  const tails = it.before || it.after || it.result;
  return (
    <Panel
      title={title}
      testId="local-evidence"
      pill={<Pill tone={pill.tone} label={pill.label} icon={main.trust === "server_verified" ? "check" : undefined} testId="evidence-trust" />}
      foot="A laptop's result is a note for people, never a pass. Only CoderHelm's own CI on the pull request turns this green."
    >
      <ItemRows s={main} round={e.round} commit={e.commit} mac={mac} />
      {tails && (
        <details className="mb-3 mt-1 overflow-hidden rounded-md border border-line" data-testid="evidence-tail">
          <summary className="cursor-pointer select-none bg-inset px-3 py-2 text-xs font-medium text-fg-secondary">Last lines of the log, secrets removed</summary>
          <div className="p-2">
            <CodeBlock
              code={[it.result && tail(it.command ?? "", it.result), it.before && tail(it.command ?? "", it.before), it.after && tail(it.command ?? "", it.after, "after the fix")].filter(Boolean).join("\n\n")}
              lang="text"
              wrap
              maxHeightClass="max-h-80"
            />
          </div>
        </details>
      )}
      {e.items.filter((x) => x !== main).map((x) => (
        <div key={x.item.id} className="border-t border-line pt-1">
          <ItemRows s={x} round={e.round} commit={e.commit} mac={mac} />
        </div>
      ))}
    </Panel>
  );
}

/** Every round's evidence, newest first (the last two). */
export function EvidencePanels({ d }: { d: LocalRunDetail }) {
  // The local review and the setup used have their own panels (own-setup-run.tsx),
  // and services theirs (services-panel.tsx).
  const rounds = (d.evidence ?? [])
    .map((e) => ({ ...e, items: e.items.filter((s) => (s.item.kind as string) !== "local_review" && (s.item.kind as string) !== "setup_used") }))
    .filter((e) => e.items.some((i) => i.item.kind !== "services"))
    .slice(0, 2);
  if (!rounds.length) return null;
  return (
    <>
      {rounds.map((e) => (
        <EvidencePanel key={e.round} d={d} e={e} />
      ))}
    </>
  );
}

/** Why the failing check can't be reproduced on a laptop, and what decides instead. */
export function CannotPanel({ d, r }: { d: LocalRunDetail; r: ReproBrief }) {
  const built = reproOf(d.evidence?.[0])?.item.full_step;
  const rows: [string, ReactNode][] = [
    ["Job", `${r.check || r.job}${r.runs_on?.length ? `, on ${r.runs_on.join(", ")}` : ""}`],
    ["Needs", <>{needsLine(r)}<Small>Names only. Values stay on GitHub.</Small></>],
    ["What runs here", r.instead ? <>The build step without deploying: <Mono>{r.instead}</Mono>{built ? ` exit ${built.exit}` : ""}</> : "Nothing: Claude reads the failing log"],
    ["What decides", "The job on the pull request, after the fix is pushed"],
  ];
  return (
    <Panel
      title="Why it can't be reproduced here"
      testId="local-cannot"
      pill={<Pill tone="muted" label="From the log only" />}
      foot="Steps that need secrets are skipped, never faked. The pull request notes which checks were only reproduced in part."
    >
      <Rows rows={rows} />
    </Panel>
  );
}

/** The machine's environment and CI's, side by side, the likeliest difference marked. */
export function DiffersTable({ d }: { d: LocalRunDetail }) {
  const df = d.differs;
  if (!df) return null;
  const mac = machineOf(d);
  const rows = differsRows(df, mac);
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-surface" data-testid="local-differs">
      <table className="w-full min-w-[32rem] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-fg-muted">
            <th className="w-40 px-3 py-2 font-medium"><span className="sr-only">What</span></th>
            <th className="px-3 py-2 font-medium">{machineLabel(d)}</th>
            <th className="px-3 py-2 font-medium">CoderHelm&rsquo;s CI</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const likely = r.key === df.likeliest_row;
            return (
              <tr key={r.key} className={likely ? "bg-bad-soft" : ""} data-likeliest={likely ? "true" : undefined}>
                <td className="px-3 py-2 text-fg-secondary">{r.label}{likely && <span className="sr-only"> (the likeliest difference)</span>}</td>
                <td className="px-3 py-2 text-fg">{r.local}</td>
                <td className="px-3 py-2 text-fg">{r.ci}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
