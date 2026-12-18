"use client";

import { useCan } from "@/hooks/use-can";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, type AwsAccountAbilities, type AwsConnection, type AwsRoleSetup, type LogGroup } from "@/lib/api";
import { timeAgo } from "@/lib/data-sources";
import { RoleGuard } from "@/components/role-guard";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Callout } from "@/components/callout";
import { StatusPill } from "@/components/status-pill";
import { Stepper } from "@/components/stepper";
import { Field } from "@/components/field";
import { Segmented } from "@/components/segmented";
import { CodeBlock } from "@/components/code-block";
import { Skeleton } from "@/components/skeleton";
import { EmptyState } from "@/components/empty-state";
import { Disclosure } from "@/components/disclosure";
import { Select } from "@/components/select";
import { SuggestInput } from "@/components/suggest-input";
import { AwsIcon, ExternalLinkIcon } from "@/components/icons";
import { Page, PageHeader, Section } from "@/components/page";
import { buttonClass, inputClass, linkButton, monoInputClass, primaryButton, secondaryButton } from "@/components/ui";
import { Code, SaveBar, SettingsRow, Switch, useDirtyForm, type DirtyForm } from "@/components/settings";
import { Chip, MoreMenu } from "@/components/list";
import { securityEmail } from "@/lib/runtime-config";
import { InfraReadsHelp } from "@/components/infra-reads";
import { awsAccessHref } from "@/lib/links";
import { PermissionsOverview, PermissionsPanel, useAwsPermissions, type AwsPermissionsApi } from "@/components/aws-permissions";

export default function AwsPageGuarded() {
  return (
    <RoleGuard need="view_integrations">
      <AwsPage />
    </RoleGuard>
  );
}

const ROLE_NAME = "CoderHelmLogReader";
const ROLE_ARN_RE = /^arn:aws:iam::\d{12}:role\/CoderHelmLogReader$/;
const REGION_RE = /^[a-z]{2}(-[a-z0-9]+)+-\d+$/;
const COMMON_REGIONS = [
  "us-east-1", "us-east-2", "us-west-1", "us-west-2", "ca-central-1", "eu-west-1", "eu-west-2", "eu-central-1",
  "eu-north-1", "ap-south-1", "ap-southeast-1", "ap-southeast-2", "ap-northeast-1", "sa-east-1",
];

/** What the role lets CoderHelm do, from the CloudFormation template it ships. */
const SCOPES: { title: string; detail: string }[] = [
  { title: "Search logs and read alarms", detail: "Logs Insights queries and matching lines in the log groups you choose, and alarm states for alert routes." },
  { title: "Read metrics and Airflow", detail: "CloudWatch metrics around a deploy, and Airflow runs and task logs as its Viewer role." },
  { title: "Describe ECS services and tasks", detail: "Which tasks behind a failing log group run, since when and how they start." },
  { title: "Find the code behind a log group", detail: "Function, image and stack tags, so a fix goes to the right repository." },
  { title: "Read which versions run (when switched on)", detail: "AMIs, node groups, database and cache updates, for Infrastructure vulnerabilities. Never Lambda settings or user data." },
];
const CANNOT = [
  "Change, delete or write anything in your account",
  "Read your data stores, secrets or function code",
  "Keep raw log lines. Only the finding and its error pattern are saved.",
];

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; connections: AwsConnection[] };

function AwsPage() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const { can } = useCan();
  const canEdit = can("integrations");
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { toast } = useToast();

  const form = useDirtyForm<AccountsForm>({}, { same: sameAccountField, disabled: load.state !== "ready" });
  const { reset } = form;

  const refresh = useCallback(async () => {
    try {
      const r = await api.listAwsConnections();
      setLoad({ state: "ready", connections: r.connections });
      reset(formFrom(r.connections));
    } catch {
      setLoad((prev) => (prev.state === "ready" ? prev : { state: "error" }));
    }
  }, [reset]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const connections = load.state === "ready" ? load.connections : [];
  const perms = useAwsPermissions(connections);
  const empty = load.state === "ready" && connections.length === 0;
  const showConnect = canEdit && (adding || empty);

  /** Every changed account, through the same requests the page always sent. */
  const save = async () => {
    for (const c of connections) {
      const f = accountValues(form.values, c.connection_id);
      if (!ROLE_ARN_RE.test(f.role_arn.trim())) return setProblem(`The role for account ${c.connection_id} must be named ${ROLE_NAME}.`);
      if (!REGION_RE.test(f.region.trim())) return setProblem(`Enter an AWS region such as us-east-1 for account ${c.connection_id}.`);
    }
    setSaving(true);
    setProblem(null);
    const roleChanged = connections.some((c) => form.isDirty(key(c.connection_id, "role_arn"), key(c.connection_id, "region")));
    const failed: string[] = [];
    for (const c of connections) {
      const id = c.connection_id;
      const f = accountValues(form.values, id);
      const dirty = (k: keyof AccountForm) => form.isDirty(key(id, k));
      try {
        if (dirty("role_arn") || dirty("region")) await api.updateAwsConnection(id, { role_arn: f.role_arn.trim(), region: f.region.trim() });
        if (dirty("log_groups")) await api.updateAwsConnection(id, { log_groups: f.log_groups });
        const account = c.abilities?.account ?? id;
        if (dirty("metrics")) await api.setAwsAbilities(account, { metrics: f.metrics });
        if (dirty("airflow")) await api.setAwsAbilities(account, { airflow: f.airflow });
        if (dirty("environments")) await api.setAwsAbilities(account, { airflow_environments: f.environments });
        if (dirty("infrastructure")) await api.setAwsAbilities(account, { infrastructure: f.infrastructure });
      } catch (e) {
        failed.push(`${id}: ${e instanceof Error && e.message ? e.message : "the request failed"}`);
      }
    }
    const edited = form.values;
    await refresh();
    if (failed.length) {
      form.update(edited);
      setProblem(`Not everything was saved. ${failed.join(" ")}`);
      toast("Could not save every change", "error");
    } else {
      toast(roleChanged ? "Saved. Test the connection to check the new role." : "AWS settings saved");
    }
    setSaving(false);
  };

  const discard = () => {
    form.discard();
    setProblem(null);
  };

  return (
    <Page>
      <PageHeader
        title="AWS"
        lead="Connect an AWS account and CoderHelm reads its CloudWatch logs every 6 hours, groups the errors it finds and suggests fixes you can turn into plans. It can only read."
        actions={
          canEdit && connections.length > 0 && !adding ? (
            <button type="button" onClick={() => setAdding(true)} className={secondaryButton}>
              Connect another account
            </button>
          ) : undefined
        }
      />

      {!canEdit && load.state !== "loading" && (
        <div className="mt-6">
          <Callout variant="neutral" live={false}>
            <p>You can see the connected accounts and act on findings. Only an admin or the owner can connect, test or remove an account.</p>
          </Callout>
        </div>
      )}

      {load.state === "loading" && (
        <div className="mt-8 grid gap-4 lg:grid-cols-3" aria-busy="true">
          <Skeleton className="h-48 lg:col-span-2" />
          <Skeleton className="h-48" />
        </div>
      )}

      {load.state === "error" && (
        <div className="mt-8">
          <Callout variant="error" title="Could not load your AWS accounts">
            <p>Nothing was changed.</p>
            <p>
              <button type="button" onClick={() => { setLoad({ state: "loading" }); refresh(); }} className={linkButton}>
                Try again
              </button>
            </p>
          </Callout>
        </div>
      )}

      {load.state === "ready" && (
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-8 lg:col-span-2">
            {/* On a phone the "what it can do" panel sits up here, folded, not 1,500px down. */}
            <div className="lg:hidden">
              <Disclosure summary="What CoderHelm can do with it">
                <ScopeCard bare />
              </Disclosure>
            </div>
            {showConnect && (
              <ConnectPanel
                first={empty}
                onCancel={empty ? undefined : () => setAdding(false)}
                onConnected={() => {
                  setAdding(false);
                  refresh();
                }}
              />
            )}
            {empty && !canEdit && (
              <EmptyState title="No AWS account is connected">Ask an admin or the owner to connect one.</EmptyState>
            )}
            {connections.length > 1 && <PermissionsOverview connections={connections} perms={perms} canEdit={canEdit} />}
            {connections.map((c) => (
              <AccountSettings key={c.connection_id} connection={c} canEdit={canEdit} form={form} onChanged={refresh} perms={perms} />
            ))}
          </div>
          <div className="hidden min-w-0 lg:block">
            <ScopeCard />
          </div>
        </div>
      )}

      {canEdit && <SaveBar count={form.count} onSave={save} onDiscard={discard} saving={saving} problem={problem} />}

      {load.state === "ready" && connections.length > 0 && <FindingsMoved />}
    </Page>
  );
}

// ── One account's settings ───────────────────────────────────────────

/** What one account's rows edit. */
interface AccountForm {
  role_arn: string;
  region: string;
  log_groups: string[];
  metrics: boolean;
  airflow: boolean;
  /** The Airflow environments agents may read. */
  environments: string[];
  /** Infrastructure vulnerabilities: read which versions run here. */
  infrastructure: boolean;
}

/** Every account's fields in one flat form, keyed "<account>:<field>", so the save bar counts fields. */
type AccountsForm = Record<string, unknown>;

const key = (id: string, field: keyof AccountForm) => `${id}:${field}`;

function airflowOn(a: AwsAccountAbilities): boolean {
  return a.airflow.on || (a.airflow.available === true && !a.airflow.switched_off && a.airflow.found.length > 0);
}

function formFrom(connections: AwsConnection[]): AccountsForm {
  const out: AccountsForm = {};
  for (const c of connections) {
    const a = c.abilities;
    const f: AccountForm = {
      role_arn: c.role_arn,
      region: c.region,
      log_groups: c.log_groups,
      metrics: a ? a.metrics.on : false,
      airflow: a ? airflowOn(a) : false,
      environments: a ? a.airflow.found.filter((e) => !a.airflow.skipped.includes(e)) : [],
      infrastructure: !!a?.infrastructure?.on,
    };
    for (const [k, v] of Object.entries(f)) out[key(c.connection_id, k as keyof AccountForm)] = v;
  }
  return out;
}

function accountValues(values: AccountsForm, id: string): AccountForm {
  return {
    role_arn: String(values[key(id, "role_arn")] ?? ""),
    region: String(values[key(id, "region")] ?? ""),
    log_groups: (values[key(id, "log_groups")] as string[]) ?? [],
    metrics: !!values[key(id, "metrics")],
    airflow: !!values[key(id, "airflow")],
    environments: (values[key(id, "environments")] as string[]) ?? [],
    infrastructure: !!values[key(id, "infrastructure")],
  };
}

/** Lists compare as sets (ticking a box off and on again is no change); text without its outer spaces. */
function sameAccountField(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    const x = [...((a as string[]) ?? [])].sort();
    const y = [...((b as string[]) ?? [])].sort();
    return x.length === y.length && x.every((v, i) => v === y[i]);
  }
  if (typeof a === "string" || typeof b === "string") return String(a ?? "").trim() === String(b ?? "").trim();
  return !!a === !!b;
}

type TestResult = { ok: boolean; message: string; at: string };

/** One line on what the account's AWS access page holds. */
function accessHelp(a: AwsAccountAbilities | null): string {
  const x = a?.access;
  const n = (x?.scopes.length ?? 0) + (x?.added ?? 0) + (x?.buckets ?? 0);
  if (!x || n === 0) return "Read-only scopes in plain words (API Gateway, Security Hub, Lambda, IAM and more), or any read action you add. None chosen yet.";
  const parts = [`${x.scopes.length} ${x.scopes.length === 1 ? "scope" : "scopes"}`];
  if (x.added) parts.push(`${x.added} added ${x.added === 1 ? "statement" : "statements"}`);
  if (x.buckets) parts.push(`${x.buckets} named ${x.buckets === 1 ? "bucket" : "buckets"}`);
  return `${parts.join(", ")}, read-only, on ${x.role}.`;
}

function AccountSettings({
  connection: c,
  canEdit,
  form,
  onChanged,
  perms,
}: {
  connection: AwsConnection;
  canEdit: boolean;
  form: DirtyForm<AccountsForm>;
  onChanged: () => void;
  perms: AwsPermissionsApi;
}) {
  const [testing, setTesting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);
  const [pickGroups, setPickGroups] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const id = c.connection_id;
  const a = c.abilities ?? null;
  const v = accountValues(form.values, id);
  const set = <K extends keyof AccountForm>(k: K, value: AccountForm[K]) => form.set(key(id, k), value);
  const dirty = (k: keyof AccountForm) => form.isDirty(key(id, k));
  const healthy = c.status !== "error";
  const lastAnalysisFailed = !!c.error_message && healthy;
  const arnOk = ROLE_ARN_RE.test(v.role_arn.trim());
  // A saved role is shown as words; the raw ARN field opens on Change. A
  // saved role that breaks the naming rule gets one warning at the top, not
  // a red field error on page load.
  const [editRole, setEditRole] = useState(false);
  const savedRoleBad = !dirty("role_arn") && !ROLE_ARN_RE.test(c.role_arn.trim());
  const roleName = c.role_arn.split("/").pop() || c.role_arn;
  const regionOk = REGION_RE.test(v.region.trim());
  const account = a?.account ?? id;

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const r = await api.testAwsConnection(id);
      setTest({ ok: r.status === "connected", message: r.status === "connected" ? "CoderHelm assumed the role." : r.message, at: new Date().toISOString() });
      onChanged();
    } catch (e) {
      setTest({ ok: false, message: e instanceof Error && e.message ? e.message : "The test could not run.", at: new Date().toISOString() });
    } finally {
      setTesting(false);
    }
  };

  const checkAbilities = async () => {
    if (!a) return;
    setChecking(true);
    try {
      await perms.check(a.account);
      toast("Checked what the role can do");
      onChanged();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "The check didn't work.", "error");
    } finally {
      setChecking(false);
    }
  };

  const disconnect = async () => {
    const ok = await confirm({
      title: `Disconnect AWS account ${id}?`,
      message: "CoderHelm stops reading its logs right away. Findings you already have are kept. The role stays in your AWS account until you delete it there.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!ok) return;
    setRemoving(true);
    try {
      await api.deleteAwsConnection(id);
      toast(`AWS account ${id} disconnected`);
      onChanged();
    } catch {
      toast("Could not disconnect. The account is still connected.", "error");
      setRemoving(false);
    }
  };

  const groupsText = v.log_groups.length > 0 ? `${v.log_groups.length} chosen` : "All log groups";

  return (
    <article id={`aws-account-${account}`} aria-label={`AWS account ${id}`} className="min-w-0 scroll-mt-20">
      <div className="flex flex-wrap items-start gap-3">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-control text-severe">
          <AwsIcon />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 font-semibold text-fg">
            AWS account {id}
            {healthy ? <Chip tone="success">Connected</Chip> : <Chip tone="danger">Cannot use the role</Chip>}
          </h2>
          <p className="text-sm text-fg-subtle">
            Last analysis {c.last_analyzed_at ? timeAgo(c.last_analyzed_at) : "not yet. The first one runs within 6 hours."}
            {(c.updated_at || c.created_at) && ` · changed ${timeAgo(c.updated_at || c.created_at || "")}`}
          </p>
        </div>
        {canEdit && (
          <MoreMenu
            label={removing ? "Disconnecting…" : testing ? "Testing…" : checking ? "Checking…" : "Actions"}
            items={[
              { label: "Test connection", onSelect: runTest, disabled: testing },
              ...(a ? [{ label: "Check what the role can do", onSelect: checkAbilities, disabled: checking }] : []),
              { label: "Disconnect", onSelect: disconnect, disabled: removing },
            ]}
          />
        )}
      </div>

      <div className="mt-3 flex flex-col gap-3 empty:hidden">
        {savedRoleBad && healthy && (
          <Callout variant="warning" title={`The role should be named ${ROLE_NAME}`} live={false}>
            <p>CoderHelm may stop reading logs if the role isn&apos;t renamed. Change it below, or recreate the role with that name in AWS.</p>
          </Callout>
        )}
        {!healthy && (
          <Callout variant="error" title="CoderHelm cannot use the role" live={false}>
            <p>{c.error_message || "The last check failed."}</p>
            <p>No logs are read until this is fixed. Check the role&apos;s trust policy, then test again.</p>
          </Callout>
        )}
        {lastAnalysisFailed && (
          <Callout variant="warning" title="The last analysis failed" live={false}>
            <p>
              {c.last_error_at ? `${timeAgo(c.last_error_at)}: ` : ""}
              {c.error_message}
            </p>
          </Callout>
        )}
        {test && (
          <Callout variant={test.ok ? "success" : "error"} title={test.ok ? "The connection works" : "The test failed"}>
            <p>{test.message}</p>
          </Callout>
        )}
        {a?.check_error && (
          <Callout variant="error" title="CoderHelm couldn't take on the role" live={false}>
            <p>{a.check_error}</p>
          </Callout>
        )}
      </div>

      {healthy && !a?.check_error && (
        <div className="mt-3">
          <PermissionsPanel account={account} perms={perms} canEdit={canEdit} />
        </div>
      )}

      <div className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface" data-testid={`aws-panel-${a?.account ?? id}`}>
        <SettingsRow
          label="Role"
          layout="stacked"
          unsaved={dirty("role_arn")}
          help={`The read only role CoderHelm takes on. It must be named ${ROLE_NAME}.`}
          control={(ids) =>
            canEdit && (editRole || dirty("role_arn")) ? (
              <div>
                <input
                  id={ids.inputId}
                  value={v.role_arn}
                  onChange={(e) => set("role_arn", e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  aria-describedby={ids.helpId}
                  aria-invalid={arnOk || !dirty("role_arn") ? undefined : true}
                  className={monoInputClass}
                />
                {dirty("role_arn") && !arnOk && <p role="alert" className="mt-1.5 text-sm text-bad">The role must be named {ROLE_NAME}.</p>}
              </div>
            ) : canEdit ? (
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <p className="min-w-0 text-sm text-fg" title={c.role_arn}>
                  <span className="font-medium [overflow-wrap:anywhere]">{roleName}</span> in account {id}
                </p>
                <button type="button" onClick={() => setEditRole(true)} className={buttonClass("secondary", "sm")}>
                  Change
                </button>
              </div>
            ) : (
              <p id={ids.inputId} className="wrap-anywhere text-sm text-fg">{c.role_arn}</p>
            )
          }
        />
        <SettingsRow
          label="AWS access"
          layout="stacked"
          help={accessHelp(a)}
          control={() => (
            <div className="flex min-w-0 flex-wrap items-center gap-3" data-testid={`aws-access-row-${account}`}>
              <Link href={awsAccessHref(account)} className={buttonClass("secondary", "sm")}>
                {canEdit ? "Choose what CoderHelm may read" : "See what CoderHelm may read"}
              </Link>
              {a?.access?.pending && <span className="text-sm text-warn">An update is waiting for an AWS admin</span>}
            </div>
          )}
        />
        <SettingsRow
          label="Region"
          controlClassName="sm:w-48"
          unsaved={dirty("region")}
          help="CoderHelm reads log groups in this region."
          control={(ids) =>
            canEdit ? (
              <div>
                <Select
                  id={ids.inputId}
                  value={v.region}
                  onChange={(r) => set("region", r)}
                  aria-describedby={ids.helpId}
                  aria-invalid={regionOk ? undefined : true}
                  className="w-full"
                  options={(COMMON_REGIONS.includes(v.region) || !v.region ? COMMON_REGIONS : [v.region, ...COMMON_REGIONS]).map((r) => ({ value: r, label: r }))}
                />
                {!regionOk && <p role="alert" className="mt-1.5 text-sm text-bad">Choose an AWS region.</p>}
              </div>
            ) : (
              <p id={ids.inputId} className="text-sm text-fg">{c.region}</p>
            )
          }
        />
        <SettingsRow
          label="Log groups"
          unsaved={dirty("log_groups")}
          help={`Which log groups CoderHelm reads. With none chosen it reads every log group in ${v.region || c.region}.`}
          control={(ids) => (
            <div className="flex flex-wrap items-center gap-3">
              <span id={ids.inputId} className="text-sm text-fg">{groupsText}</span>
              {canEdit && (
                <button type="button" aria-expanded={pickGroups} onClick={() => setPickGroups((p) => !p)} className={buttonClass("secondary", "sm")}>
                  {pickGroups ? "Done" : "Choose log groups"}
                </button>
              )}
            </div>
          )}
        >
          {pickGroups && <LogGroupsPicker connection={c} chosen={v.log_groups} onChange={(g) => set("log_groups", g)} />}
        </SettingsRow>
        {a && (
          <>
            <SettingsRow
              label="Metrics"
              layout="toggle"
              unsaved={dirty("metrics")}
              help={
                <>
                  CloudWatch metrics for ECS, RDS, Lambda, CloudFront, load balancers, SQS and DynamoDB.
                  {a.metrics.available === false && <span className="block text-warn">The role can&apos;t read this yet.</span>}
                  {a.metrics.available === null && <span className="block text-warn">Not checked yet.</span>}
                </>
              }
              control={(ids) => (
                <Switch
                  id={ids.inputId}
                  checked={v.metrics}
                  onChange={(on) => set("metrics", on)}
                  labelledBy={ids.labelId}
                  describedBy={ids.helpId}
                  disabled={!canEdit || a.metrics.available !== true}
                />
              )}
            />
            <SettingsRow
              label="Infrastructure vulnerabilities"
              layout="toggle"
              unsaved={dirty("infrastructure")}
              help={<InfraReadsHelp a={a} on={v.infrastructure} live={perms.of(a.account).view} />}
              control={(ids) => (
                <Switch
                  id={ids.inputId}
                  checked={v.infrastructure}
                  onChange={(on) => set("infrastructure", on)}
                  labelledBy={ids.labelId}
                  describedBy={ids.helpId}
                  disabled={!canEdit}
                />
              )}
            />
            <SettingsRow
              label="Airflow"
              layout="toggle"
              unsaved={dirty("airflow") || dirty("environments")}
              help={
                <>
                  DAGs, DAG runs, task instances, task logs and import errors on MWAA, read as Airflow&apos;s Viewer role.
                  {a.airflow.available === false && <span className="block text-warn">The role can&apos;t read this yet.</span>}
                  {a.airflow.available === null && <span className="block text-warn">Not checked yet.</span>}
                </>
              }
              control={(ids) => (
                <Switch
                  id={ids.inputId}
                  checked={v.airflow}
                  onChange={(on) => set("airflow", on)}
                  labelledBy={ids.labelId}
                  describedBy={ids.helpId}
                  disabled={!canEdit || a.airflow.available !== true}
                />
              )}
            >
              {a.airflow.available && a.airflow.found.length > 0 && v.airflow && (
                <fieldset className="min-w-0">
                  <legend className="text-sm font-medium text-fg">Airflow environments</legend>
                  <p className="mt-0.5 text-sm text-fg-muted">Found in {a.region}. Agents read the production one unless the work names another.</p>
                  <ul className="mt-2 space-y-1.5">
                    {a.airflow.found.map((env) => (
                      <li key={env}>
                        <label className="flex items-center gap-2.5 text-sm text-fg">
                          <input
                            type="checkbox"
                            checked={v.environments.includes(env)}
                            disabled={!canEdit}
                            onChange={(e) =>
                              set("environments", a.airflow.found.filter((x) => (x === env ? e.target.checked : v.environments.includes(x))))
                            }
                            className="h-4 w-4 accent-good-solid"
                          />
                          <span className="wrap-anywhere">{env}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              )}
            </SettingsRow>
          </>
        )}
      </div>

    </article>
  );
}

const GROUP_PAGE = 50;

/** The log groups in the account, ticked into the form; the save bar saves them. */
function LogGroupsPicker({ connection, chosen, onChange }: { connection: AwsConnection; chosen: string[]; onChange: (names: string[]) => void }) {
  const [groups, setGroups] = useState<LogGroup[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(GROUP_PAGE);

  useEffect(() => {
    let live = true;
    api
      .discoverLogGroups(connection.connection_id)
      .then((r) => live && setGroups(r.log_groups))
      .catch(() => live && (setError(true), setGroups([])));
    return () => {
      live = false;
    };
  }, [connection.connection_id]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const all = groups ?? [];
    // Chosen groups that no longer exist stay listed so they can be removed.
    const gone = connection.log_groups.filter((n) => !all.some((g) => g.name === n)).map((name) => ({ name }) as LogGroup);
    return [...gone, ...all].filter((g) => g.name.toLowerCase().includes(needle));
  }, [groups, q, connection.log_groups]);

  const toggle = (name: string) => onChange(chosen.includes(name) ? chosen.filter((n) => n !== name) : [...chosen, name]);
  const searchId = `lg-search-${connection.connection_id}`;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {error && (
        <Callout variant="warning" title="Could not list the log groups">
          <p>Test the connection first. You can still remove groups chosen earlier.</p>
        </Callout>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={searchId} className="sr-only">Search log groups</label>
        <input
          id={searchId}
          value={q}
          onChange={(e) => { setQ(e.target.value); setShown(GROUP_PAGE); }}
          placeholder={groups ? `Search ${groups.length} log groups` : "Search log groups"}
          className={`${inputClass} min-w-0 flex-1`}
        />
        <button type="button" onClick={() => onChange([])} disabled={chosen.length === 0} className={buttonClass("ghost", "sm")}>
          Clear (read all)
        </button>
      </div>
      {groups === null ? (
        <p role="status" className="text-sm text-fg-subtle">Listing log groups…</p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-fg-subtle">{q ? `No log group matches "${q}".` : "No log groups in this region."}</p>
      ) : (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {filtered.slice(0, shown).map((g) => (
            <li key={g.name}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-raised">
                <input type="checkbox" checked={chosen.includes(g.name)} onChange={() => toggle(g.name)} className="h-4 w-4 shrink-0 accent-good-solid" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-fg">{g.name}</span>
                  {g.stored_bytes !== undefined ? (
                    <span className="block text-xs text-fg-muted">
                      {formatBytes(g.stored_bytes)}
                      {g.retention_days ? ` · kept ${g.retention_days} days` : ""}
                    </span>
                  ) : groups.length > 0 ? (
                    <span className="block text-xs text-warn">No longer in this account</span>
                  ) : null}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {filtered.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + GROUP_PAGE)} className={`${linkButton} self-start`}>
          Show {Math.min(GROUP_PAGE, filtered.length - shown)} more
        </button>
      )}
    </div>
  );
}

// ── What the role allows ─────────────────────────────────────────────

function ScopeCard({ bare = false }: { bare?: boolean }) {
  return (
    <aside aria-labelledby={bare ? undefined : "scope-heading"} aria-label={bare ? "What CoderHelm can do with it" : undefined} className={`min-w-0 text-sm ${bare ? "" : "rounded-lg border border-line bg-surface p-4"}`}>
      {!bare && <h2 id="scope-heading" className="font-semibold text-fg">What CoderHelm can do with it</h2>}
      <p className="mt-1 text-fg-muted">
        The role is read only. Its policy allows exactly this, and the External ID means only your team&apos;s CoderHelm can use it.
      </p>
      <ul className="mt-3 flex flex-col gap-2.5">
        {SCOPES.map((s) => (
          <li key={s.title} className="flex gap-2.5">
            <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-good-solid" />
            <span>
              <span className="block text-fg">{s.title}</span>
              <span className="block text-fg-muted">{s.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 font-semibold text-fg">It cannot</p>
      <ul className="mt-2 flex flex-col gap-1.5 text-fg-muted">
        {CANNOT.map((c) => (
          <li key={c} className="flex gap-2.5">
            <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-line-emphasis" />
            {c}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-fg-muted">
        Questions? Write to{" "}
        <a href={`mailto:${securityEmail()}`} className={`${linkButton} text-fg-secondary`}>
          {securityEmail()}
        </a>
        .
      </p>
    </aside>
  );
}

// ── Connecting an account ────────────────────────────────────────────

const CONNECT_STEPS = [
  { id: "role", label: "Create the read-only role" },
  { id: "details", label: "Paste its ARN and region" },
  { id: "check", label: "Check and connect" },
];

function ConnectPanel({ first, onCancel, onConnected }: { first: boolean; onCancel?: () => void; onConnected: () => void }) {
  const [how, setHow] = useState<"stack" | "manual">("stack");
  const [cfn, setCfn] = useState<AwsRoleSetup | null>(null);
  const [cfnError, setCfnError] = useState<string | null>(null);
  const [launched, setLaunched] = useState(false);
  const [roleArn, setRoleArn] = useState("");
  const [region, setRegion] = useState("us-east-1");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const { toast } = useToast();

  // The External ID is stored per team, so both ways of setting up agree on it.
  useEffect(() => {
    let live = true;
    api
      .getCfnUrl()
      .then((d) => live && setCfn(d))
      .catch((e) => live && setCfnError(e instanceof Error && e.message ? e.message : "Reload the page, or create the role yourself with the other option."));
    return () => {
      live = false;
    };
  }, []);

  const arn = roleArn.trim();
  const arnOk = ROLE_ARN_RE.test(arn);
  const regionOk = REGION_RE.test(region.trim());
  const current = !launched && how === "stack" && !arn ? "role" : !arnOk || !regionOk ? "details" : "check";

  const connect = async () => {
    setSaving(true);
    setResult(null);
    try {
      const r = await api.createAwsConnection(arn, region.trim());
      if (r.error) {
        setResult({ ok: false, message: r.message || "CoderHelm could not use the role." });
      } else {
        toast("AWS account connected");
        onConnected();
      }
    } catch (e) {
      setResult({ ok: false, message: e instanceof Error && e.message ? e.message : "The request failed. Nothing was saved." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="connect-heading" className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="connect-heading" className="text-lg font-semibold text-fg">
            {first ? "Connect your AWS account" : "Connect another AWS account"}
          </h2>
          <p className="mt-1 text-sm text-fg-muted">About 3 minutes. You need permission to create an IAM role in the account.</p>
        </div>
        {onCancel && (
          <button type="button" onClick={onCancel} className={secondaryButton}>
            Cancel
          </button>
        )}
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
        <Stepper steps={CONNECT_STEPS} current={current} label="Connection steps" />

        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-col gap-3">
            <h3 className="font-semibold text-fg">1. Create the read-only role</h3>
            <div className="max-w-full"><Segmented
              label="How to create the role"
              options={[
                { value: "stack", label: "With CloudFormation" },
                { value: "manual", label: "I'll make it myself" },
              ]}
              value={how}
              onChange={setHow}
            /></div>
            {how === "stack" ? (
              <div className="flex flex-col gap-3 text-sm text-fg-muted">
                <p>
                  Opens the AWS console with a stack that creates the role <code className="text-fg">{ROLE_NAME}</code> and nothing else.
                  Review it, press Create stack, then copy <span className="text-fg">RoleArn</span> from the stack&apos;s Outputs tab.
                </p>
                <div>
                  <a
                    href={cfn?.cfn_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-disabled={!cfn}
                    onClick={(e) => {
                      if (!cfn) e.preventDefault();
                      else setLaunched(true);
                    }}
                    className={`${primaryButton} gap-2 ${cfn ? "" : "pointer-events-none opacity-50"}`}
                  >
                    Open the stack in AWS
                    <span aria-hidden="true" className="scale-90"><ExternalLinkIcon /></span>
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </div>
                {cfnError && (
                  <Callout variant="error" title="Could not prepare the stack link">
                    <p>{cfnError}</p>
                  </Callout>
                )}
              </div>
            ) : (
              <ManualRole setup={cfn} />
            )}
            <div>
              {cfn ? (
                <CodeBlock code={cfn.external_id} title="Your External ID" testId="external-id" />
              ) : (
                <p className="text-xs text-fg-muted">{cfnError ? "Your External ID couldn't load." : "Loading your External ID…"}</p>
              )}
              <p className="mt-1.5 text-xs text-fg-muted">
                It stops anyone else{cfn?.self_hosted ? " with access to this install's AWS account" : " using CoderHelm"} from assuming your role. The stack fills it in for you.
              </p>
            </div>
          </div>

          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (arnOk && regionOk && !saving) connect();
            }}
          >
            <h3 className="font-semibold text-fg">2. Paste its ARN and region</h3>
            <Field
              id="aws-role-arn"
              label="Role ARN"
              helper={<>Looks like <code className="wrap-anywhere">arn:aws:iam::123456789012:role/{ROLE_NAME}</code>.</>}
              error={arn && !arnOk ? <>The role must be named {ROLE_NAME}: <code className="wrap-anywhere">arn:aws:iam::&lt;12 digit account&gt;:role/{ROLE_NAME}</code></> : undefined}
            >
              {(props) => (
                <input
                  {...props}
                  value={roleArn}
                  onChange={(e) => { setRoleArn(e.target.value); setResult(null); }}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={`arn:aws:iam::123456789012:role/${ROLE_NAME}`}
                  className={monoInputClass}
                />
              )}
            </Field>
            <Field
              id="aws-region"
              label="Region of your logs"
              helper="CoderHelm reads log groups in this region."
              error={region.trim() && !regionOk ? "Enter an AWS region such as us-east-1." : undefined}
            >
              {(props) => (
                <SuggestInput
                  {...props}
                  value={region}
                  onChange={(v) => { setRegion(v); setResult(null); }}
                  suggestions={COMMON_REGIONS}
                  spellCheck={false}
                  autoComplete="off"
                  className={`${inputClass} max-w-xs`}
                />
              )}
            </Field>

            <h3 className="font-semibold text-fg">3. Check and connect</h3>
            <p className="-mt-2 text-sm text-fg-muted">CoderHelm tries the role once before it saves anything.</p>
            {result && !result.ok && (
              <Callout variant="error" title="CoderHelm could not use the role">
                <p>{result.message}</p>
                <p>
                  Check that the trust policy names account {cfn?.account_id ?? "shown in step 1"} and your External ID, then try again.
                </p>
              </Callout>
            )}
            <div>
              <button type="submit" disabled={!arnOk || !regionOk || saving} className={primaryButton}>
                {saving ? "Checking the role…" : "Check and connect"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}

// ── Making the role by hand ──────────────────────────────────────────

/** The role's trust policy, as the template writes it. */
function trustPolicy(setup: AwsRoleSetup): string {
  const condition: Record<string, unknown> = { StringEquals: { "sts:ExternalId": setup.external_id } };
  if (setup.trusted_role_prefix) condition.ArnLike = { "aws:PrincipalArn": `arn:aws:iam::${setup.account_id}:role/${setup.trusted_role_prefix}*` };
  return JSON.stringify(
    { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { AWS: `arn:aws:iam::${setup.account_id}:root` }, Action: "sts:AssumeRole", Condition: condition }] },
    null,
    2,
  );
}

/** Every action this release's role allows, scoped as the template scopes them. */
function permissionsPolicy(setup: AwsRoleSetup): string {
  const all = [...new Set(setup.abilities.flatMap((g) => g.actions))];
  const special = ["airflow:InvokeRestApi", "iam:SimulatePrincipalPolicy", "cloudformation:DescribeStacks"];
  const statements: Record<string, unknown>[] = [{ Effect: "Allow", Action: all.filter((a) => !special.includes(a)), Resource: "*" }];
  if (all.includes("airflow:InvokeRestApi")) statements.push({ Effect: "Allow", Action: "airflow:InvokeRestApi", Resource: "arn:aws:airflow:*:*:role/*/Viewer" });
  if (all.includes("iam:SimulatePrincipalPolicy")) statements.push({ Effect: "Allow", Action: "iam:SimulatePrincipalPolicy", Resource: "arn:aws:iam::<this account>:role/CoderHelmLogReader" });
  // Only CoderHelm's own update stacks: another stack's parameters aren't read.
  if (all.includes("cloudformation:DescribeStacks")) statements.push({ Effect: "Allow", Action: "cloudformation:DescribeStacks", Resource: "arn:aws:cloudformation:*:<this account>:stack/CoderHelmLogReaderUpdate-*/*" });
  return JSON.stringify({ Version: "2012-10-17", Statement: statements }, null, 2);
}

/** The trust and every action the role needs, from the install itself (its own account, this release's permissions). */
function ManualRole({ setup }: { setup: AwsRoleSetup | null }) {
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);
  if (!setup) return <p className="text-sm text-fg-muted">Loading what the role needs…</p>;
  const download = async () => {
    setDownloading(true);
    try {
      const text = await api.downloadAwsTemplate("role");
      const url = URL.createObjectURL(new Blob([text], { type: "text/yaml" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "coderhelm-log-reader.yaml";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast("Could not download the template. Try again.", "error");
    } finally {
      setDownloading(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 text-sm text-fg-muted" data-testid="aws-manual-role">
      <ol className="flex list-decimal flex-col gap-2 pl-5">
        <li>
          Create an IAM role named <code className="text-fg">{ROLE_NAME}</code> with this trust policy. It lets account{" "}
          <code className="text-fg" data-testid="aws-trusted-account">{setup.account_id}</code>
          {setup.self_hosted ? " (this install's own AWS account)" : ""} take it on only with your External ID
          {setup.trusted_role_prefix ? (
            <>
              , and only from its roles named <code className="text-fg">{setup.trusted_role_prefix}*</code>
            </>
          ) : null}
          .
        </li>
      </ol>
      <CodeBlock code={trustPolicy(setup)} lang="json" title="Trust policy" testId="aws-trust-policy" />
      <ol start={2} className="flex list-decimal flex-col gap-2 pl-5">
        <li>
          Add this as the role&apos;s permissions policy. Every action only reads. It covers{" "}
          {setup.abilities.map((g) => g.name).join(", ")}.
        </li>
      </ol>
      <CodeBlock code={permissionsPolicy(setup)} lang="json" title="Permissions policy" testId="aws-permissions-policy" />
      <div>
        <button type="button" onClick={download} disabled={downloading} className={secondaryButton}>
          {downloading ? "Downloading…" : "Download the template"}
        </button>
        <p className="mt-1.5 text-xs text-fg-muted">The CloudFormation template this install uses, with its account filled in. Upload it in CloudFormation instead of the link.</p>
      </div>
    </div>
  );
}

// ── Findings ─────────────────────────────────────────────────────────

/** Findings moved to the Logs page; this anchor (#findings) points there. */
function FindingsMoved() {
  return (
    <Section id="findings" title="Findings" description="Errors CoderHelm finds in these accounts' logs.">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4 text-sm">
        <p className="min-w-0 text-fg-muted">
          Findings, fix PRs and automatic fixes now live on the Logs page.
        </p>
        <Link href="/logs" className={secondaryButton}>
          Open Logs
        </Link>
      </div>
    </Section>
  );
}

function formatBytes(bytes: number): string {
  if (!bytes) return "Empty";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}
