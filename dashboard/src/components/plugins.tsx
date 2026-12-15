"use client";

import { billingActionWords } from "@/lib/billing-audit";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { usePluginsFlagDetail, type PluginsFlag } from "@/hooks/use-plugins-flag";
import { DRAFT_STATUS, RISK_ABOUT, RISK_LABEL, refusalText, RUN_STATUS, type AuditEvent, type DraftStatus, type Risk, type RunStatus } from "@/lib/plugins";
import { Callout } from "./callout";
import { RoleGuard } from "./role-guard";
import { Chip, List, ListError, ListRow, ListSkeleton, type Tone } from "./list";
import { Page, PageHeader } from "./page";
import { buttonClass, linkButton } from "./ui";
import { Code } from "./settings/code";

/**
 * Renders a plugin page only when the team's `plugins` flag is on. Off says
 * so with who can turn it on (or the switch, for someone who may); a flag
 * that couldn't be read is an error with a retry, never "off". `title`
 * names the page while it checks.
 */
export function PluginsGate({ title, need = "plugins.view", children }: { title: string; need?: string; children: ReactNode }) {
  const flag = usePluginsFlagDetail();
  if (flag.state === "checking") {
    return (
      <Page>
        <PageHeader title={title} />
        <div className="mt-8">
          <ListSkeleton rows={3} label="Loading" />
        </div>
      </Page>
    );
  }
  if (flag.state === "error") {
    return (
      <Page>
        <PageHeader title={title} />
        <div className="mt-6 max-w-xl" data-testid="plugins-flag-error">
          <ListError title="We couldn't check whether plugins are on" onRetry={flag.retry}>
            The check didn&rsquo;t answer, so nothing here is shown yet. Try again in a moment.
          </ListError>
        </div>
      </Page>
    );
  }
  if (flag.state === "off") {
    return (
      <Page>
        <PageHeader title={title} />
        <div className="mt-6 max-w-xl" data-testid="plugins-off">
          <PluginsOff flag={flag} />
        </div>
      </Page>
    );
  }
  return <RoleGuard need={need}>{children}</RoleGuard>;
}

function PluginsOff({ flag }: { flag: PluginsFlag }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const turnOn = async () => {
    setBusy(true);
    setFailed("");
    try {
      await flag.setOn(true);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const where = flag.selfHosted ? "this organization" : "this team";
  return (
    <Callout title={`Plugins are off for ${where}`}>
      {flag.canToggle ? (
        <p>Turn them on to add plugin sources and install plugins. Nothing runs until an admin installs a plugin.</p>
      ) : flag.selfHosted ? (
        <p>The owner of this CoderHelm install can turn them on from this page.</p>
      ) : (
        <p>CoderHelm support turns plugins on for a team. Ask them if your team wants plugins.</p>
      )}
      {failed && (
        <p className="pt-1 text-bad" role="alert">
          {failed}
        </p>
      )}
      <p className="flex flex-wrap items-center gap-3 pt-1">
        {flag.canToggle && (
          <button type="button" onClick={() => void turnOn()} disabled={busy} className={buttonClass("primary", "sm")} data-testid="plugins-turn-on">
            {busy ? "Turning on" : "Turn plugins on"}
          </button>
        )}
        <Link href="/" className={linkButton}>
          Back to Runs
        </Link>
      </p>
    </Callout>
  );
}

const RISK_TONE: Record<Risk, Tone> = { read: "neutral", write: "waiting", consequential: "danger" };

/** How much a tool may do, as a chip with its meaning on hover. */
export function RiskChip({ risk }: { risk: Risk }) {
  return (
    <span data-testid="risk-chip" data-risk={risk}>
      <Chip tone={RISK_TONE[risk]} title={RISK_ABOUT[risk]}>
        {RISK_LABEL[risk]}
      </Chip>
    </span>
  );
}

export function DraftStatusChip({ status }: { status: DraftStatus }) {
  const s = DRAFT_STATUS[status] ?? { label: status, tone: "neutral" as const };
  return (
    <span data-testid="draft-status" data-status={status}>
      <Chip tone={s.tone}>{s.label}</Chip>
    </span>
  );
}

export function RunStatusChip({ status }: { status: RunStatus }) {
  const s = RUN_STATUS[status] ?? { label: status, tone: "neutral" as const };
  return (
    <span data-testid="run-status" data-status={status}>
      <Chip tone={s.tone}>{s.label}</Chip>
    </span>
  );
}

/** A refusal, said plainly: the code's meaning, or the server's own sentence. */
export function Refusal({ code, message, title = "This can't be done" }: { code?: string; message?: string; title?: string }) {
  const text = refusalText(code) || message || "";
  if (!text) return null;
  return (
    <div data-testid="refusal" data-code={code || ""}>
      <Callout variant="warning" title={title}>
        <p>{text}</p>
      </Callout>
    </div>
  );
}

const ACTOR_KIND: Record<AuditEvent["actor_kind"], string> = { person: "Person", agent: "Agent", schedule: "Schedule", system: "CoderHelm" };

/** "draft.approved" → "Draft approved". */
export function actionWords(action: string): string {
  if (action.startsWith("billing.")) return billingActionWords(action);
  const words = action.replace(/[._]/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Audit events as a list, newest first as the server sends them. */
export function AuditList({ events, label = "Audit log" }: { events: AuditEvent[]; label?: string }) {
  return (
    <List label={label}>
      {events.map((e) => (
        <ListRow
          key={e.id}
          testId="audit-event"
          data={{ action: e.action }}
          status={{ tone: /fail|refus|denied|reject|stop/.test(e.result + e.action) ? "danger" : e.risk === "consequential" ? "waiting" : "neutral" }}
          title={
            <>
              {actionWords(e.action)}
              {e.tool && <> <Code>{e.tool}</Code></>}
            </>
          }
          meta={[
            `${ACTOR_KIND[e.actor_kind] ?? e.actor_kind}: ${e.actor}`,
            e.plugin_id ? `${e.plugin_id}${e.plugin_version ? ` ${e.plugin_version}` : ""}` : null,
            e.result,
          ]}
          summary={e.detail}
          chips={e.risk ? <RiskChip risk={e.risk} /> : undefined}
          time={e.at}
        />
      ))}
    </List>
  );
}
