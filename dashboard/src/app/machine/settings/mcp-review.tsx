"use client";

// What a repository's MCP server would start on this machine, shown before the
// person says yes: on its first yes, after it changed, and when they turn it
// back on. The yes is for what is shown: if it changes before the machine takes
// the yes, the machine keeps it off and shows the newer one.

import { Modal, ModalCancel, modalActions } from "@/components/modal";
import { primaryButton } from "@/components/ui";
import { changeLine, notShown, startsWith, type McpShown, type McpView } from "@/lib/mcp-shown";
import { shownName, type OwnServer } from "@/lib/own-mcp";

/** What it starts, a part on each line. Beside another version, the parts only this one has stand out. */
function Starts({ title, view, other, testId }: { title: string; view: McpView; other?: McpView | null; testId: string }) {
  const lines = startsWith(view);
  const others = other ? startsWith(other) : null;
  return (
    <div className="min-w-0" data-testid={testId}>
      <h3 className="text-xs font-medium text-fg-muted">{title}</h3>
      <ol className="mt-1 min-w-0 rounded-md border border-line bg-canvas px-3 py-2 font-mono text-xs leading-5">
        {lines.map((l, i) => (
          <li key={i} className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${i ? "pl-4" : ""} ${!others ? "text-fg" : others.includes(l) ? "text-fg-muted" : "font-semibold text-fg"}`}>
            {l}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Names({ title, names }: { title: string; names?: string[] }) {
  if (!names?.length) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-fg-muted">{title}</dt>
      <dd className="mt-0.5 font-mono text-xs leading-5 text-fg [overflow-wrap:anywhere]">{names.join(", ")}</dd>
    </div>
  );
}

export function McpReview({
  server,
  shown,
  verb,
  saving,
  onApprove,
  onClose,
}: {
  server: OwnServer;
  shown: McpShown;
  verb: string;
  saving: boolean;
  onApprove: () => void;
  onClose: () => void;
}) {
  const { now, was } = shown;
  const changes = shown.changes ?? [];
  const before = was && startsWith(was).join("\n") !== startsWith(now).join("\n") ? was : null;
  const missing = notShown(shown);
  return (
    <Modal
      open
      sheet
      wide
      onOpenChange={(v) => !v && onClose()}
      title={`${changes.length ? "Approve the changed" : "Approve"} ${shownName(server)}?`}
      description={changes.length ? `It comes from ${server.repo} and isn't as you approved it.` : `It comes from ${server.repo}. Runs on this ${verb} would start it as you.`}
      testId="mcp-review"
      footer={
        <div className={modalActions}>
          <ModalCancel>Not now</ModalCancel>
          <button type="button" className={primaryButton} disabled={saving} onClick={onApprove}>
            Approve
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {changes.length > 0 && (
          <div>
            <h3 className="text-xs font-medium text-fg-muted">What changed</h3>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-fg" data-testid="mcp-review-changes">
              {changes.map((c, i) => (
                <li key={i} className="[overflow-wrap:anywhere]">
                  {changeLine(c)}
                </li>
              ))}
            </ul>
          </div>
        )}
        {before && <Starts title="As you approved it" view={before} other={now} testId="mcp-review-was" />}
        <Starts title={now.address ? "Its address now" : before ? "What it runs now" : "What it runs"} view={now} other={before} testId="mcp-review-now" />
        {(now.env?.length || now.headers?.length || now.files?.length) && (
          <dl className="space-y-3">
            <Names title="Variables it is given" names={now.env} />
            <Names title="Headers it sends" names={now.headers} />
            <Names title="Files of the repository it names" names={now.files} />
          </dl>
        )}
        {missing.length > 0 && (
          <div>
            <h3 className="text-xs font-medium text-fg-muted">What this doesn&rsquo;t show</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-fg-secondary" data-testid="mcp-review-missing">
              {missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
