"use client";

import { CodeBlock } from "@/components/code-block";
import { ShapeIcon, StatusText, Time, formatDuration, type StatusLook } from "@/components/list";
import type { EnvBuild } from "@/lib/cloud-env";

export function buildLook(b: EnvBuild): StatusLook {
  switch (b.stage) {
    case "waiting":
      return { label: "Waiting to start", tone: "live", live: true };
    case "running":
      return { label: "Building", tone: "live", live: true };
    case "ready":
      return { label: "Works", tone: "success" };
    case "checks_failed":
      return { label: "Works, and a check failed", tone: "waiting" };
    default:
      return { label: "Didn't build", tone: "danger" };
  }
}

/** One build: its result, its steps and checks, and the last lines of what failed. */
export function BuildReport({ build }: { build: EnvBuild }) {
  return (
    <div className="space-y-3" data-testid="cloud-env-build" data-stage={build.stage}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
        <StatusText look={buildLook(build)} />
        {build.trial && <span>Tried, not saved</span>}
        <Time iso={build.ended_at || build.at} />
        {build.commit && <span className="text-data">{build.commit.slice(0, 7)}</span>}
      </div>
      {build.stage === "checks_failed" && <p className="text-sm text-fg-muted">Setup worked, so runs can use it. The check fails on your default branch as it is now.</p>}
      {build.why && <p className="text-sm text-fg">{build.why}</p>}
      {build.parts.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {build.parts.map((p, i) => (
            <li key={i} className="px-4 py-2">
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <ShapeIcon shape={p.ok ? "check" : "cross"} tone={p.ok ? "success" : p.check ? "waiting" : "danger"} />
                <span className={`min-w-0 flex-1 truncate ${p.check ? "font-mono text-xs" : ""}`}>{p.name}</span>
                <span className="sr-only">{p.ok ? "worked" : "failed"}</span>
                {p.seconds > 0 && <span className="text-xs text-numeric text-fg-muted">{formatDuration(p.seconds)}</span>}
              </div>
              {!p.ok && p.last.length > 0 && (
                <CodeBlock code={p.last.join("\n")} lang="text" label={`The last lines of ${p.name}`} wrap maxHeightClass="max-h-64" className="mt-2" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
