"use client";

// Local runs on the Navigator: who runs what, and where. Shown only when the
// server says where any ticket's run runs (the team's local_runs flag is on).
// Each person's machine gets one line: what runs there now and what waits.

import { CloudIcon, LaptopIcon } from "@/components/icons";
import { Ico, WhereChip } from "@/components/local/parts";
import { SectionHeading } from "@/components/page";
import type { CourseItem } from "@/lib/navigator";

export function WhereRuns({ items }: { items: CourseItem[] }) {
  const on = items.filter((i) => i.runs_on);
  if (!on.length) return null;
  const local = on.filter((i) => i.runs_on!.executor === "local");
  const cloud = on.filter((i) => i.runs_on!.executor === "cloud");
  const byMachine = new Map<string, { person: string; running: number; waiting: number; offline: boolean }>();
  for (const i of local) {
    const r = i.runs_on!;
    const name = r.machine_name || `${r.person_name ?? "Someone"}'s machine`;
    const e = byMachine.get(name) ?? { person: r.person_name ?? "", running: 0, waiting: 0, offline: false };
    if (r.task) e.running += 1;
    else e.waiting += 1;
    e.offline = e.offline || !!r.offline;
    byMachine.set(name, e);
  }
  return (
    <section aria-labelledby="h-where" className="mt-10 min-w-0" data-testid="navigator-where">
      <SectionHeading id="h-where">Who runs what</SectionHeading>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Tile icon={<LaptopIcon />} label="On laptops" n={local.length} testId="navigator-where-local" />
        <Tile icon={<CloudIcon />} label="In the cloud" n={cloud.length} testId="navigator-where-cloud" />
      </div>
      {byMachine.size > 0 && (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {[...byMachine.entries()].map(([name, e]) => (
            <li key={name} className="flex min-w-0 flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <WhereChip place="local" label={name} />
              <span className="text-fg-secondary">
                {e.running ? `${e.running} running` : "Nothing running"}
                {e.waiting ? `, ${e.waiting} waiting` : ""}
              </span>
              {e.offline && <span className="text-xs text-warn-strong">Offline: the cloud takes what waits</span>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
        Where it runs: <WhereChip place="local" label="Machine name" /> a person&rsquo;s laptop, <WhereChip place="cloud" label="CoderHelm cloud" /> CoderHelm&rsquo;s cloud.
      </p>
    </section>
  );
}

function Tile({ icon, label, n, testId }: { icon: React.ReactNode; label: string; n: number; testId: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3" data-testid={testId}>
      <p className="flex items-center gap-1.5 text-xs text-fg-muted"><Ico>{icon}</Ico>{label}</p>
      <p className="mt-1 text-lg font-semibold text-numeric text-fg-strong">{n}</p>
    </div>
  );
}
