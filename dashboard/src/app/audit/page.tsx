"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { pluginsApi, PluginError, type AuditEvent, type InstalledPlugin } from "@/lib/plugins";
import { AuditList } from "@/components/plugins";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { ListEmpty, ListError, ListSkeleton, LoadMore, useListParams } from "@/components/list";
import { Select } from "@/components/select";
import { useShellBilling } from "@/components/billing/billing-shell";

// The audit log: one stream of who or what triggered each plugin run, the
// plugin version, every tool and its risk, approvals and results, and the
// team's other recorded steps (local runs, agent decisions, setup, billing).

const ACTIONS: { value: string; label: string }[] = [
  { value: "", label: "Everything" },
  { value: "plugin.installed", label: "Installs" },
  { value: "plugin.updated", label: "Updates" },
  { value: "plugin.rolled_back", label: "Rollbacks" },
  { value: "run.started", label: "Runs started" },
  { value: "run.refused", label: "Runs refused" },
  { value: "tool.called", label: "Tool calls" },
  { value: "draft.approved", label: "Approvals" },
  { value: "draft.stopped", label: "Stops" },
  { value: "draft.published", label: "Publishes" },
  { value: "schedule.cancelled", label: "Cancelled publishes" },
  { value: "runner_registered", label: "Machines connected" },
  { value: "runner_revoked", label: "Machines removed" },
  { value: "local_run_offered", label: "Local runs offered" },
  { value: "local_run_claimed", label: "Local runs claimed" },
  { value: "local_run_round", label: "Local fix rounds" },
  { value: "local_run_finished", label: "Local runs finished" },
  { value: "local_run_fell_back", label: "Local runs moved to the cloud" },
  { value: "upload_refused", label: "Uploads refused" },
  { value: "run_token_call", label: "Run token calls" },
  { value: "local_runs_policy_changed", label: "Local run rules changed" },
];

// The team's audit log, whatever its plugins flag: setup runs, billing,
// support, local runs and agent decisions are here too, so it needs only
// the permission to read it.
export default function AuditPageGated() {
  return (
    <RoleGuard need="plugins.audit">
      <Suspense fallback={<Page><PageHeader title="Audit log" /><div className="mt-8"><ListSkeleton rows={4} label="Loading the audit log" /></div></Page>}>
        <AuditPage />
      </Suspense>
    </RoleGuard>
  );
}

function AuditPage() {
  const [params, setParams] = useListParams({ plugin: "", action: "" });
  // Billing's own entries (spec 14.3), once billing exists for this team.
  const billingOn = useShellBilling().on;
  const actions = billingOn ? [...ACTIONS, { value: "billing", label: "Billing" }] : ACTIONS;
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  useEffect(() => {
    pluginsApi.installed().then((r) => setPlugins(r.plugins)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await pluginsApi.audit({ plugin: params.plugin || undefined, action: params.action || undefined });
      setEvents(r.events);
      setNext(r.next);
      setError("");
    } catch (e) {
      setError(e instanceof PluginError || e instanceof Error ? e.message : "The request failed.");
      setEvents((prev) => prev ?? []);
    }
  }, [params.plugin, params.action]);

  useEffect(() => {
    setEvents(null);
    load();
  }, [load]);

  const loadMore = async () => {
    if (!next) return;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const r = await pluginsApi.audit({ plugin: params.plugin || undefined, action: params.action || undefined, cursor: next });
      setEvents((prev) => [...(prev ?? []), ...r.events]);
      setNext(r.next);
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const filtered = !!params.plugin || !!params.action;
  return (
    <Page>
      <PageHeader title="Audit log" lead="What happened on the team and who did it: plugin runs and approvals, local runs, agent decisions, setup runs and billing." />
      <div className="mt-8 flex flex-wrap items-end gap-3" data-testid="audit-filters">
        <div className="min-w-0">
          <label htmlFor="audit-plugin" className="mb-1.5 block text-sm font-semibold text-fg">
            Plugin
          </label>
          <Select
            id="audit-plugin"
            className="w-full max-w-xs"
            value={params.plugin}
            onChange={(v) => setParams({ plugin: v })}
            options={[{ value: "", label: "All plugins" }, ...plugins.map((p) => ({ value: p.id, label: p.name }))]}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="audit-action" className="mb-1.5 block text-sm font-semibold text-fg">
            What happened
          </label>
          <Select id="audit-action" className="w-full max-w-xs" value={params.action} onChange={(v) => setParams({ action: v })} options={actions} />
        </div>
      </div>
      {error && (
        <div className="mt-6">
          <ListError title="We couldn't load the audit log" onRetry={load}>
            {error}
          </ListError>
        </div>
      )}
      <div className="mt-6">
        {events === null ? (
          <ListSkeleton rows={4} label="Loading the audit log" />
        ) : events.length === 0 ? (
          <ListEmpty title={filtered ? "Nothing matches" : "Nothing logged yet"} onClear={filtered ? () => setParams({ plugin: "", action: "" }) : undefined} />
        ) : (
          <AuditList events={events} />
        )}
      </div>
      <LoadMore hasMore={!!next} loading={loadingMore} onClick={loadMore} failed={moreFailed} />
    </Page>
  );
}
