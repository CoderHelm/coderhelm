"use client";

// What a repository's MCP server would start on this machine, shown before the
// person says yes: on its first yes, after it changed, and when they turn it
// back on. The yes is for what is shown: if it changes before the machine takes
// the yes, the machine keeps it off and shows the newer one.

import { Modal, ModalCancel, modalActions } from "@/components/modal";
import { Code } from "@/components/settings/code";
import { primaryButton } from "@/components/ui";
import { changeWords, codeOf, comparedLines, lettersOf, nameOk, notShown, startsWith, type McpShown, type McpView } from "@/lib/mcp-shown";
import { shownName, type OwnServer } from "@/lib/own-mcp";

/** What it starts, a part on each line. */
function Starts({ title, view }: { title: string; view: McpView }) {
  return (
    <div className="min-w-0" data-testid="mcp-review-now">
      <h3 className="text-xs font-medium text-fg-muted">{title}</h3>
      <ol className="mt-1 min-w-0 rounded-md border border-line bg-canvas px-3 py-2 font-mono text-xs leading-5 text-fg">
        {startsWith(view).map((l, i) => (
          <li key={i} className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${i ? "pl-4" : ""}`}>
            <Letters text={l} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The approved one and this one in one block: what both have once, and each difference marked "was" or "now". */
function Compared({ title, was, now }: { title: string; was: McpView; now: McpView }) {
  return (
    <div className="min-w-0" data-testid="mcp-review-compared">
      <h3 className="text-xs font-medium text-fg-muted">{title}</h3>
      <ol className="mt-1 min-w-0 rounded-md border border-line bg-canvas px-3 py-2 font-mono text-xs leading-5">
        {comparedLines(was, now).map((l, i) => (
          <li key={i} className="flex min-w-0 gap-2">
            <span className={`w-7 shrink-0 font-sans ${l.in === "now" ? "font-semibold text-fg" : "text-fg-muted"}`}>{l.in === "both" ? "" : l.in}</span>
            <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
              {l.in === "was" ? <del className="text-fg-muted line-through"><Letters text={l.text} /></del> : l.in === "now" ? <ins className="font-semibold text-fg no-underline"><Letters text={l.text} /></ins> : <span className="text-fg-muted"><Letters text={l.text} /></span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A line as it is, with each letter that isn't plain ASCII marked and its code beside it. */
function Letters({ text }: { text: string }) {
  return (
    <>
      {lettersOf(text).map((t, i) =>
        t.plain ? (
          t.text
        ) : (
          <mark key={i} className="rounded-sm bg-warn-soft px-0.5 text-warn-strong">
            {t.text}
            <span className="font-sans"> {codeOf(t.text)} </span>
          </mark>
        ),
      )}
    </>
  );
}

function Names({ title, kind, names }: { title: string; kind: "variable" | "header" | "file"; names?: string[] }) {
  if (!names?.length) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-fg-muted">{title}</dt>
      <dd className="mt-1 flex min-w-0 flex-wrap gap-x-2 gap-y-1 text-xs text-fg-secondary">
        {names.map((n, i) => (
          <span key={i} className="min-w-0">
            <Code>
              <Letters text={n} />
            </Code>
            {kind !== "file" && !nameOk(kind, n) && <span className="text-warn-strong"> isn&rsquo;t a valid {kind} name</span>}
          </span>
        ))}
      </dd>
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
              {changes.map((c, i) => {
                const w = changeWords(c);
                return (
                  <li key={i}>
                    {w.before}{" "}
                    {w.name && (
                      <>
                        <Code>
                          <Letters text={w.name} />
                        </Code>{" "}
                      </>
                    )}
                    {w.after}
                  </li>
                );
              })}
              {!!shown.more && <li>{shown.more} more that {shown.more === 1 ? "isn\u2019t" : "aren\u2019t"} listed here</li>}
            </ul>
          </div>
        )}
        {before ? <Compared title={now.command ? "What it runs" : "Its address"} was={before} now={now} /> : <Starts title={now.command ? "What it runs" : "Its address"} view={now} />}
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
        {(now.env?.length || now.headers?.length || now.files?.length) && (
          <dl className="space-y-3">
            <Names title="Variables it is given" kind="variable" names={now.env} />
            <Names title="Headers it sends" kind="header" names={now.headers} />
            <Names title="Files of the repository it names" kind="file" names={now.files} />
          </dl>
        )}
      </div>
    </Modal>
  );
}
