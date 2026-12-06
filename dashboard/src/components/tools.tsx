"use client";

import { Switch } from "./settings/switch";

import { CodeBlock, jsonOrText } from "./code-block";
import { StatusPill } from "./status-pill";
import { Callout } from "./callout";
import { focusRing } from "./ui";
import { diffLines, type Tool, type ToolRunResult } from "@/lib/tools";

/** On/off switch, matching the data-source switch. */
export function ToolSwitch({ on, label, busy, onToggle }: { on: boolean; label: string; busy?: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-2.5">
      <Switch checked={on} label={label} disabled={busy} onChange={onToggle} />
      <span className="w-14 text-sm text-fg-secondary">{busy ? "Saving…" : on ? "On" : "Off"}</span>
    </div>
  );
}

/** Where a tool stands, in one pill. */
export function ToolStatus({ tool }: { tool: Tool }) {
  if (!tool.approved) return <StatusPill tone="warning">Waiting for approval</StatusPill>;
  if (tool.awaiting_approval) return <StatusPill tone="warning">New version waiting</StatusPill>;
  if (!tool.enabled) return <StatusPill>Approved, off</StatusPill>;
  return <StatusPill tone="success">Approved, on</StatusPill>;
}

/** What a run sent and got back. */
export function RunResult({ run, label = "Result" }: { run: ToolRunResult; label?: string }) {
  if (!run.ok) {
    return (
      <Callout variant={run.refused ? "warning" : "error"} title={run.refused ? "Refused, nothing was sent" : "The run didn't work"}>
        <p>{run.message}</p>
        {run.fix && <p className="mt-1 text-fg-muted">{run.fix}</p>}
      </Callout>
    );
  }
  return (
    <div className="rounded-lg border border-line bg-canvas">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{label}</span>
        <span className="text-xs text-fg-muted">
          {[run.note, typeof run.ms === "number" ? `${run.ms} ms` : "", run.hidden_count ? `${run.hidden_count} values hidden` : ""]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      <CodeBlock {...jsonOrText(run.result ?? "")} label={label} wrap maxHeightClass="max-h-80" className="!rounded-none !border-0" />
      {run.sent && (
        <details className="border-t border-line px-4 py-2.5">
          <summary className="cursor-pointer text-xs text-fg-muted">What was sent (values travel separately)</summary>
          <CodeBlock {...jsonOrText(run.sent)} label="What was sent" wrap className="mt-2" />
        </details>
      )}
    </div>
  );
}

/** A line diff between two versions' text. */
export function VersionDiff({ before, after, label }: { before: string; after: string; label: string }) {
  const lines = diffLines(before, after);
  return (
    <CodeBlock
      code={lines.map((l) => `${l.kind === "added" ? "+" : l.kind === "removed" ? "-" : " "}${l.text}`).join("\n")}
      diff
      wrap
      label={label}
    />
  );
}
