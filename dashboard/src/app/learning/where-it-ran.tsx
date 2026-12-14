"use client";

// Learning, "Where it ran": the cloud coder against the pool of people's own
// machines. Both are scored on what became of the work (merged, the re-check
// on the first try, review rounds, time, reverts). The local pool's model
// use is on each person's own Claude plan, so it isn't compared; the cloud's
// shows as tokens per merged pull request.

import { CloudIcon, LaptopIcon } from "@/components/icons";
import { Ico, Pill } from "@/components/local/parts";
import { Section } from "@/components/page";
import type { Tone } from "@/components/list/status";
import { tokensShort } from "@/lib/local-run-view";
import type { LocalLearning, PoolStats } from "@/lib/local-runs";

const STATUS: Record<PoolStats["status"], { label: string; tone: Tone }> = {
  even: { label: "Even", tone: "neutral" },
  trying: { label: "Trying", tone: "live" },
  ahead: { label: "Ahead", tone: "success" },
  behind: { label: "Behind", tone: "waiting" },
};

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "None yet");

export function WhereItRan({ data }: { data: LocalLearning }) {
  return (
    <div data-testid="learning-where">
      <Section
        title="Coding agent, by where it ran"
        description="Both are scored on what became of the work: merged, re-check, review rounds, time and reverts."
        className="mt-6"
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Pool icon={<CloudIcon />} title="Cloud coder" sub={`${data.cloud.runs} runs, 30 days`} p={data.cloud} cloud />
          <Pool icon={<LaptopIcon />} title="Local coder pool" sub={`${data.local.machines ?? data.by_machine.length} machines · ${data.local.runs} runs, 30 days`} p={data.local} />
        </div>
      </Section>

      <Section title="By machine">
        {data.by_machine.length ? (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-fg-muted">
                  <th className="px-4 py-2.5 font-medium">Machine</th>
                  <th className="px-4 py-2.5 text-right font-medium">Runs</th>
                  <th className="px-4 py-2.5 text-right font-medium">Merged</th>
                  <th className="px-4 py-2.5 text-right font-medium">Re-check, first try</th>
                  <th className="px-4 py-2.5 text-right font-medium">Review rounds</th>
                  <th className="px-4 py-2.5 text-right font-medium">Reverted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.by_machine.map((m) => (
                  <tr key={`${m.person_name}:${m.machine_name}`}>
                    <td className="px-4 py-3">
                      <span className="block font-medium text-fg">{m.machine_name}</span>
                      <span className="block text-xs text-fg-muted">{m.person_name}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-numeric text-fg">{m.runs}</td>
                    <td className="px-4 py-3 text-right text-numeric text-fg">{m.merged}</td>
                    <td className="px-4 py-3 text-right text-numeric text-fg">{m.first_try} of {m.runs}</td>
                    <td className="px-4 py-3 text-right text-numeric text-fg">{m.rounds.toFixed(1)}</td>
                    <td className="px-4 py-3 text-right text-numeric text-fg">{m.reverted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-fg-muted">No runs on people&rsquo;s machines yet.</p>
        )}
      </Section>

      {data.findings.length > 0 && (
        <Section title="What the record says">
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {data.findings.map((f) => (
              <li key={f.title} className="px-4 py-3">
                <p className="text-sm font-medium text-fg">{f.title}</p>
                <p className="mt-0.5 text-sm text-fg-muted">{f.body}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Pool({ icon, title, sub, p, cloud = false }: { icon: React.ReactNode; title: string; sub: string; p: PoolStats; cloud?: boolean }) {
  const st = STATUS[p.status];
  const cells: [string, string, string][] = [
    ["Merged", pct(p.merged, p.runs), `${p.merged} of ${p.runs}`],
    ["Re-check, first try", pct(p.first_try, p.runs), cloud ? "Passed in a clean copy" : `Passed locally ${p.local_pass ?? 0}%`],
    ["Review rounds", p.rounds.toFixed(1), "Per pull request"],
    ["Time to pull request", `${p.minutes_to_pr} min`, "Median"],
    ["Reverted", String(p.reverted), pct(p.reverted, p.merged)],
    cloud
      ? ["Model use", p.tokens_per_merge ? `${tokensShort(p.tokens_per_merge)} tokens` : "None yet", "Per merged PR, team budget"]
      : ["Model use", "Personal plans", "Not compared"],
  ];
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4" aria-label={title} data-testid={cloud ? "pool-cloud" : "pool-local"}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line-strong bg-raised text-fg-secondary">
          <Ico size="h-4 w-4">{icon}</Ico>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">{title}</p>
          <p className="text-xs text-fg-muted">{sub}</p>
        </div>
        <Pill tone={st.tone} label={st.label} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
        {cells.map(([k, v, s]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-fg-muted">{k}</dt>
            <dd className="mt-0.5 text-lg font-semibold text-numeric text-fg-strong">{v}</dd>
            <dd className="text-xs text-fg-muted">{s}</dd>
          </div>
        ))}
      </dl>
      {p.note && <p className="mt-4 border-t border-line pt-3 text-xs text-fg-muted">{p.note}</p>}
    </section>
  );
}
