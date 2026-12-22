// The run page's parts for the local self-review before upload and for
// "Use my setup": the "Local review, on Dana's MacBook" panel (advisory:
// it never approves or blocks) and the "From Dana's setup" card, which
// names what the run used that the cloud and the reviewer don't have.

import type { ReactNode } from "react";
import { BookIcon, CheckIcon, DatabaseIcon, GlobeIcon, LayersIcon, PenIcon, UsersIcon, WrenchIcon } from "@/components/icons";
import { Ico, Pill } from "@/components/local/parts";
import { usedLine } from "@/lib/own-mcp";
import { callsWord, notesWord, tokensWord, usedIsEmpty, type LocalReview, type Severity, type SetupUsed } from "@/lib/own-setup";

const SEVERITY: Record<Severity, { tone: "danger" | "waiting" | "muted"; label: string }> = {
  high: { tone: "danger", label: "High" },
  medium: { tone: "waiting", label: "Medium" },
  low: { tone: "muted", label: "Low" },
};

/** "Local review, on Dana's MacBook": each note, fixed or left and why. */
export function LocalReviewPanel({ review, machine, whose }: { review: LocalReview; machine: string; /** "your", or "Dana's". */ whose: string }) {
  const n = review.findings.length;
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface" aria-labelledby="local-review-h" data-testid="local-review">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-3">
        <h2 id="local-review-h" className="text-sm font-semibold text-fg">Local review, on {machine}</h2>
        <p className="text-xs text-fg-muted" data-testid="local-review-meta">
          {n ? notesWord(n) : "No notes"} · {tokensWord(review.tokens)} on {whose} Claude plan
        </p>
      </div>
      {n > 0 ? (
        <ul className="divide-y divide-line">
          {review.findings.map((f) => {
            const at = f.line ? `${f.file}:${f.line}` : f.file;
            const sev = SEVERITY[f.severity] ?? SEVERITY.low;
            return (
              <li key={f.id} className="flex min-w-0 items-start gap-3 px-4 py-3" data-testid="local-review-note" data-fixed={f.fixed ? "true" : "false"}>
                {f.fixed ? (
                  <span aria-label="Fixed" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-good-soft text-good">
                    <Ico size="h-3 w-3"><CheckIcon /></Ico>
                  </span>
                ) : (
                  <span aria-label="Left" className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-line-strong" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-fg [overflow-wrap:anywhere]">{f.text}</p>
                  <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]">
                    {f.fixed ? (
                      "Fixed by the run"
                    ) : (
                      <>
                        <span className="font-mono">{at}</span> · {sev.label}
                        {f.why_left ? <> · Claude left it: {f.why_left}</> : null}
                      </>
                    )}
                  </p>
                </div>
                {!f.fixed && (
                  <span className="shrink-0">
                    <Pill tone={sev.tone} label={sev.label} icon={sev.tone === "danger" ? "warn" : undefined} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-fg-secondary">The review found nothing to change.</p>
      )}
      <p className="border-t border-line px-4 py-3 text-xs text-fg-muted">
        Advisory. It never approves or blocks; CoderHelm&rsquo;s reviewer does that on the pull request.
      </p>
    </section>
  );
}

function Row({ icon, title, sub }: { icon: ReactNode; title: ReactNode; sub: ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-2">
      <Ico className="mt-1 text-fg-muted">{icon}</Ico>
      <span className="min-w-0">
        <span className="block text-sm text-fg [overflow-wrap:anywhere]">{title}</span>
        <span className="block text-xs text-fg-muted [overflow-wrap:anywhere]">{sub}</span>
      </span>
    </li>
  );
}

/** "From Dana's setup": what the run used of the person's own setup, by name only. */
export function SideFromSetup({ used, who }: { used: SetupUsed; /** "you", or the person's first name. */ who: string }) {
  const whose = who === "you" ? "your" : `${who}'s`;
  if (usedIsEmpty(used) && !used.dropped.length) return null;
  const changed = [...used.skills, ...used.agents].filter((i) => i.changed);
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4" aria-labelledby="from-setup-h" data-testid="local-side-setup">
      <h2 id="from-setup-h" className="text-sm font-semibold text-fg">From {whose} setup</h2>
      <ul className="mt-3 space-y-2.5">
        {used.skills.map((s) => (
          <Row key={`s-${s.name}`} icon={<LayersIcon />} title={`Skill: ${s.name}`} sub={`From ${whose} Claude`} />
        ))}
        {used.agents.map((a) => (
          <Row key={`a-${a.name}`} icon={<UsersIcon />} title={`Helper agent: ${a.name}`} sub="Its own tools cut to the run's" />
        ))}
        {used.mcp.map((m) => (
          <Row
            key={`m-${m.server}`}
            icon={<DatabaseIcon />}
            title={usedLine(m.server, m.tools.reduce((n, t) => n + t.calls, 0))}
            sub={m.tools.some((t) => t.calls > 0) ? callsWord(m.tools) : "Its tools were there; Claude didn't need them"}
          />
        ))}
        {used.claude_md && <Row icon={<PenIcon />} title="CLAUDE.md" sub="Read before the team's rules, which win" />}
        {used.auto_memory && <Row icon={<BookIcon />} title="Auto memory, read only" sub="Never written by the run" />}
        {used.toolchain_install && <Row icon={<WrenchIcon />} title="Toolchains" sub="Installed with mise before Claude started" />}
        {used.private_hosts.length > 0 && <Row icon={<GlobeIcon />} title="Company network" sub={used.private_hosts.join(", ")} />}
      </ul>
      {changed.length > 0 && (
        <p className="mt-3 text-xs text-fg-muted" data-testid="local-side-setup-changed">
          {changed.map((c) => c.name).join(", ")} changed since {who} turned {changed.length === 1 ? "it" : "them"} on, and passed the check again.
        </p>
      )}
      {used.dropped.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-xs text-fg-muted" data-testid="local-side-setup-dropped">
          {used.dropped.map((d) => (
            <li key={`${d.item}-${d.why}`}>
              {d.item}: {d.why}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 border-t border-line pt-3 text-xs text-fg-muted" data-testid="local-side-setup-cloud">
        {used.mcp.length > 0 ? `The cloud and the reviewer can't call ${whose} MCP servers or repeat what they returned.` : "The cloud and the reviewer don't have these."} The pull request says so.
      </p>
    </section>
  );
}
