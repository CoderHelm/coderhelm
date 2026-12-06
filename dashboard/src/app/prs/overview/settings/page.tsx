"use client";

// Pull requests settings: which paths are sensitive in each repo, the
// security deadlines the overview measures against, and the weekly digest and
// per-pull-request nudges. The digest and nudges are off until a team turns
// them on. Anyone can read these; changing them needs agent settings.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type PrSettings } from "@/lib/api";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { Select } from "@/components/select";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { useCan } from "@/hooks/use-can";
import { inputClass, linkButton } from "@/components/ui";
import { SaveBar, SettingsRow, SettingsSection, Switch, useDirtyForm } from "@/components/settings";

const DEFAULT_SENSITIVE = ["**/auth/**", "**/payments/**", "**/secrets/**", "**/infra/**", "**/migrations/**"];

interface Form {
  /** One repo a line: `owner/repo: pattern, pattern`. */
  sensitive: string;
  critical: string;
  high: string;
  medium: string;
  low: string;
  digest: boolean;
  channel: string;
  to: string;
  nudges: boolean;
}

const EMPTY: Form = {
  sensitive: "",
  critical: "7",
  high: "30",
  medium: "90",
  low: "180",
  digest: false,
  channel: "slack",
  to: "",
  nudges: false,
};

function toForm(s: PrSettings): Form {
  return {
    sensitive: Object.entries(s.sensitive ?? {})
      .map(([repo, pats]) => `${repo}: ${pats.join(", ")}`)
      .join("\n"),
    critical: String(s.sla?.critical ?? 7),
    high: String(s.sla?.high ?? 30),
    medium: String(s.sla?.medium ?? 90),
    low: String(s.sla?.low ?? 180),
    digest: !!s.digest?.enabled,
    channel: s.digest?.channel || "slack",
    to: (s.digest?.to ?? []).join("\n"),
    nudges: !!s.nudges?.enabled,
  };
}

/** Pure: the form as settings, or the first line that isn't `owner/repo: patterns`. */
function fromForm(f: Form): PrSettings | string {
  const sensitive: Record<string, string[]> = {};
  for (const line of f.sensitive.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const at = line.indexOf(":");
    const repo = at > 0 ? line.slice(0, at).trim() : "";
    if (repo.split("/").length !== 2) return `"${line}" isn't owner/repo: patterns`;
    sensitive[repo] = line
      .slice(at + 1)
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
  }
  const days = (v: string) => Number.parseInt(v, 10) || 0;
  return {
    sensitive,
    sla: { critical: days(f.critical), high: days(f.high), medium: days(f.medium), low: days(f.low) },
    digest: {
      enabled: f.digest,
      channel: f.channel as PrSettings["digest"]["channel"],
      to: f.channel === "email" ? f.to.split(/[\n,]/).map((a) => a.trim()).filter(Boolean) : [],
    },
    nudges: { enabled: f.nudges },
  };
}

export default function PrSettingsGuarded() {
  return (
    <RoleGuard need="view">
      <PrSettingsPage />
    </RoleGuard>
  );
}

function PrSettingsPage() {
  const { toast } = useToast();
  const { ready, can } = useCan();
  const admin = ready && can("agent_settings");
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useDirtyForm<Form>(EMPTY, { disabled: !loaded });
  const { reset } = form;

  const load = useCallback(async () => {
    try {
      reset(toForm(await api.prsSettings()));
      setLoaded(true);
      setLoadFailed(null);
    } catch (e) {
      setLoadFailed(e instanceof ApiError && e.status === 404 ? "This install's CoderHelm doesn't have these settings yet." : "The settings couldn't be loaded.");
    }
  }, [reset]);
  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    const body = fromForm(form.values);
    if (typeof body === "string") {
      setProblem(body);
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      reset(toForm(await api.savePrSettings(body)));
      toast("Pull requests settings saved");
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : "The settings weren't saved. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const v = form.values;
  const off = !admin;
  return (
    <Page testId="prs-settings">
      <PageHeader
        title="Pull requests settings"
        lead="What the overview counts as sensitive, the security deadlines it measures against, and the digest and nudges it can send."
        actions={
          <Link href="/prs/overview" className={linkButton}>
            Back to the overview
          </Link>
        }
      />
      {loadFailed ? (
        <p className="mt-6 text-sm text-zinc-400" data-testid="prs-settings-error">
          {loadFailed}
        </p>
      ) : !loaded ? (
        <Skeleton className="mt-6 h-64" />
      ) : (
        <div className="mt-6 space-y-8 pb-24">
          {ready && !admin && <p className="text-sm text-zinc-400">You can read these. Changing them needs the agent settings permission.</p>}
          <SettingsSection
            id="sensitive"
            title="Sensitive paths"
            description="Merges that touch these paths without an owner's review are counted in Security and policy."
          >
            <SettingsRow
              label="Per repo"
              layout="stacked"
              unsaved={form.isDirty("sensitive")}
              help={`One repo a line, as owner/repo: patterns. A repo not listed uses ${DEFAULT_SENSITIVE.join(", ")}.`}
              control={(ids) => (
                <textarea
                  id={ids.inputId}
                  aria-describedby={ids.helpId}
                  data-testid="prs-settings-sensitive"
                  className={`${inputClass} min-h-24 text-xs`}
                  placeholder="acme/checkout: cart/rounding/**, *.pem"
                  value={v.sensitive}
                  disabled={off}
                  onChange={(e) => form.set("sensitive", e.target.value)}
                />
              )}
            />
          </SettingsSection>
          <SettingsSection id="sla" title="Security deadlines" description="Days to fix by severity. A known-exploited vulnerability counts as critical.">
            {(["critical", "high", "medium", "low"] as const).map((k) => (
              <SettingsRow
                key={k}
                label={k[0].toUpperCase() + k.slice(1)}
                unsaved={form.isDirty(k)}
                controlClassName="sm:w-32"
                control={(ids) => (
                  <input
                    id={ids.inputId}
                    type="number"
                    min={1}
                    max={730}
                    data-testid={`prs-settings-sla-${k}`}
                    className={inputClass}
                    value={v[k]}
                    disabled={off}
                    onChange={(e) => form.set(k, e.target.value)}
                  />
                )}
              />
            ))}
          </SettingsSection>
          <SettingsSection id="digest" title="Weekly digest" description="Off until you turn it on. Monday at 13:00 UTC: the overview's summary, the three largest changes since last week, pull requests past p95 by repo, obligations and CoderHelm's line.">
            <SettingsRow
              label="Send the weekly digest"
              layout="toggle"
              unsaved={form.isDirty("digest")}
              control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} checked={v.digest} disabled={off} testId="prs-settings-digest" onChange={(c) => form.set("digest", c)} />}
            />
            {v.digest && (
              <SettingsRow
                label="Send it to"
                unsaved={form.isDirty("channel")}
                help={v.channel === "email" ? "Team members only: an address outside the team is skipped." : "The Slack or Teams channels your team connected for updates."}
                controlClassName="sm:w-48"
                control={(ids) => (
                  <Select
                    id={ids.inputId}
                    value={v.channel}
                    disabled={off}
                    onChange={(c) => form.set("channel", c)}
                    options={[
                      { value: "slack", label: "Slack" },
                      { value: "teams", label: "Teams" },
                      { value: "email", label: "Email" },
                    ]}
                  />
                )}
              />
            )}
            {v.digest && v.channel === "email" && (
              <SettingsRow
                label="Addresses"
                layout="stacked"
                unsaved={form.isDirty("to")}
                help="One a line, up to 20."
                control={(ids) => (
                  <textarea
                    id={ids.inputId}
                    aria-describedby={ids.helpId}
                    data-testid="prs-settings-digest-to"
                    className={`${inputClass} min-h-20`}
                    placeholder="octocat@example.com"
                    value={v.to}
                    disabled={off}
                    onChange={(e) => form.set("to", e.target.value)}
                  />
                )}
              />
            )}
          </SettingsSection>
          <SettingsSection id="nudges" title="Nudges" description="Off until you turn it on. A private email to whoever holds the turn, when a pull request passes its stage's p85, again two and four working days later, then never again. One with activity in the last working day is skipped.">
            <SettingsRow
              label="Send nudges"
              layout="toggle"
              unsaved={form.isDirty("nudges")}
              help="Only to team members whose GitHub login is linked."
              control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={v.nudges} disabled={off} testId="prs-settings-nudges" onChange={(c) => form.set("nudges", c)} />}
            />
          </SettingsSection>
        </div>
      )}
      {admin && <SaveBar count={form.count} onSave={save} onDiscard={form.discard} saving={saving} problem={problem} />}
    </Page>
  );
}
