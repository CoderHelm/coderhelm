"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, ApiError, type AwsAccessCatalog, type AwsAccessChoice, type AwsAccessStatement, type AwsAccessView } from "@/lib/api";
import { timeAgo } from "@/lib/data-sources";
import { useCan } from "@/hooks/use-can";
import { RoleGuard } from "@/components/role-guard";
import { useToast } from "@/components/toast";
import { Callout } from "@/components/callout";
import { CodeBlock } from "@/components/code-block";
import { Disclosure } from "@/components/disclosure";
import { Segmented } from "@/components/segmented";
import { Skeleton } from "@/components/skeleton";
import { ExternalLinkIcon } from "@/components/icons";
import { Page, PageHeader, Section } from "@/components/page";
import { Chip } from "@/components/list";
import { SaveBar } from "@/components/settings";
import { buttonClass, fullWidthOnPhone, inputClass, linkButton, monoInputClass, primaryButton, secondaryButton } from "@/components/ui";

// What CoderHelm may read in one AWS account, chosen here instead of by
// editing IAM: a checklist of read-only scopes in plain words, named
// buckets, and access added by picking AWS read actions or pasting a
// statement. CoderHelm only records the choice; the account's AWS admin
// applies it with one CloudFormation update, after seeing the exact policy
// diff. A run that needed a read links here with it ticked (?grant=, ?add=).

export default function AwsAccessGuarded() {
  return (
    <RoleGuard need="view_integrations">
      <Suspense fallback={<Page><PageHeader title="AWS access" /><Skeleton className="mt-8 h-64" /></Page>}>
        <AwsAccessPage />
      </Suspense>
    </RoleGuard>
  );
}

type Statement = { actions: string[]; resources: string[]; note?: string; words?: string };

function choiceOf(v: AwsAccessView): AwsAccessChoice {
  return {
    scopes: v.scopes.filter((s) => s.on).map((s) => s.key),
    buckets: [...v.buckets],
    custom: v.added.map((c) => ({ actions: c.actions, resources: c.resources, note: c.note })),
    role: v.role === v.connected_role ? "" : v.role,
  };
}

const key = (c: Statement) => `${c.actions.join(",")}|${c.resources.join(",")}`;

function same(a: AwsAccessChoice, b: AwsAccessChoice): boolean {
  const s = (x: string[]) => [...x].sort().join(",");
  return (
    s(a.scopes) === s(b.scopes) &&
    s(a.buckets) === s(b.buckets) &&
    s(a.custom.map(key)) === s(b.custom.map(key)) &&
    (a.role ?? "") === (b.role ?? "")
  );
}

/** What a run asked for, from the link: scopes to tick and statements to add. */
function asked(params: URLSearchParams): { scopes: string[]; added: Statement[] } {
  const scopes = (params.get("grant") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  let added: Statement[] = [];
  const raw = params.get("add");
  if (raw) {
    try {
      const v = JSON.parse(raw);
      added = (Array.isArray(v) ? v : [v]).filter((x) => Array.isArray(x?.actions));
    } catch {
      added = [];
    }
  }
  return { scopes, added };
}

function AwsAccessPage() {
  const params = useSearchParams();
  const account = params.get("account") ?? "";
  const { can } = useCan();
  const canEdit = can("integrations");
  const { toast } = useToast();
  const [view, setView] = useState<AwsAccessView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choice, setChoice] = useState<AwsAccessChoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fromRun, setFromRun] = useState<string[]>([]);
  const applied = useRef(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const v = await api.getAwsAccess(account);
      setView(v);
      setChoice((c) => c ?? choiceOf(v));
      return v;
    } catch (e) {
      setLoadError(e instanceof ApiError && e.status === 404 ? "That AWS account isn't connected." : "We couldn't load this account's AWS access.");
      return null;
    }
  }, [account]);

  useEffect(() => {
    if (account) void load();
  }, [account, load]);

  // A run's grant link: tick what it asked for, once, as unsaved changes.
  useEffect(() => {
    if (!view || !choice || applied.current) return;
    applied.current = true;
    const want = asked(params);
    if (!want.scopes.length && !want.added.length) return;
    const names: string[] = [];
    const next = { ...choice, scopes: [...choice.scopes], custom: [...choice.custom] };
    for (const k of want.scopes) {
      const s = view.scopes.find((x) => x.key === k);
      if (s && !next.scopes.includes(k)) next.scopes.push(k);
      if (s) names.push(s.short);
    }
    for (const a of want.added) {
      if (!next.custom.some((c) => key(c) === key(a))) next.custom.push({ actions: a.actions, resources: a.resources?.length ? a.resources : ["*"] });
      names.push(a.actions.join(", "));
    }
    setChoice(next);
    setFromRun(names);
  }, [view, choice, params]);

  const saved = useMemo(() => (view ? choiceOf(view) : null), [view]);
  const dirty = !!choice && !!saved && !same(choice, saved);

  const save = async () => {
    if (!choice) return;
    setSaving(true);
    setProblem(null);
    try {
      const v = await api.putAwsAccess(account, choice);
      setView(v);
      setChoice(choiceOf(v));
      setFromRun([]);
      toast(v.pending ? "Saved. The update is ready for an AWS admin of the account." : "Saved. AWS already holds this.");
      document.getElementById("update")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      const body = e instanceof ApiError ? e.body : undefined;
      const errs = Array.isArray(body?.errors) ? (body!.errors as string[]) : [];
      setProblem(errs.length ? errs.join(" ") : e instanceof ApiError && e.message ? e.message : "Nothing was saved. Try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!account) {
    return (
      <Page>
        <PageHeader title="AWS access" />
        <div className="mt-8">
          <Callout variant="neutral" title="Pick an account">
            <p>
              Open AWS access from an account on the <Link href="/settings/integrations/aws" className={linkButton}>AWS</Link> page.
            </p>
          </Callout>
        </div>
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        title="AWS access"
        lead={
          view ? (
            <>
              What CoderHelm may read in account <span className="font-mono tabular-nums">{view.account}</span> ({view.region}), through the role{" "}
              <span className="font-mono">{view.role}</span>. Read-only: CoderHelm never changes anything in AWS, holds no IAM permission, and never reads secret values.
            </>
          ) : (
            "What CoderHelm may read in this AWS account, read-only."
          )
        }
      />
      {loadError && (
        <div className="mt-8">
          <Callout variant="error" title={loadError}>
            <p>
              <button type="button" className={linkButton} onClick={() => void load()}>
                Try again
              </button>{" "}
              or go back to <Link href="/settings/integrations/aws" className={linkButton}>AWS</Link>.
            </p>
          </Callout>
        </div>
      )}
      {!view && !loadError && (
        <div className="mt-8 space-y-4" aria-busy="true">
          <Skeleton className="h-24" />
          <Skeleton className="h-80" />
        </div>
      )}
      {view && choice && (
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-8 lg:col-span-2">
            {fromRun.length > 0 && (
              <Callout variant="info" title="A run asked for this read" testId="access-from-run">
                <p>
                  {fromRun.join(" and ")} {fromRun.length === 1 ? "is" : "are"} ticked below. Save, then an AWS admin of the account applies the update. CoderHelm checks the access again and starts a new run by itself.
                </p>
              </Callout>
            )}
            {!canEdit && (
              <Callout variant="neutral" live={false}>
                <p>You can see what CoderHelm may read. Only an admin or the owner can change it.</p>
              </Callout>
            )}
            <Scopes view={view} choice={choice} canEdit={canEdit} onChange={setChoice} />
            <Databases view={view} />
            <Buckets view={view} choice={choice} canEdit={canEdit} onChange={setChoice} />
            <AddedAccess view={view} choice={choice} canEdit={canEdit} onChange={setChoice} />
            <Adopt view={view} choice={choice} canEdit={canEdit} onChange={setChoice} />
            <Update view={view} dirty={dirty} canEdit={canEdit} onChecked={(v) => { setView(v); }} />
          </div>
          <div className="min-w-0">
            <Never view={view} />
          </div>
        </div>
      )}
      {canEdit && view && choice && (
        <SaveBar
          count={dirty ? 1 : 0}
          onSave={() => void save()}
          onDiscard={() => {
            setChoice(saved);
            setFromRun([]);
            setProblem(null);
          }}
          saving={saving}
          problem={problem}
          saveLabel="Save and prepare the update"
        />
      )}
    </Page>
  );
}

// ── The checklist ────────────────────────────────────────────────────

function StateChip({ on, applied }: { on: boolean; applied: boolean }) {
  if (on && applied) return <Chip tone="success">In AWS</Chip>;
  if (on) return <Chip tone="waiting">Not in AWS yet</Chip>;
  if (applied) return <Chip tone="neutral">Removed on update</Chip>;
  return null;
}

function Scopes({ view, choice, canEdit, onChange }: { view: AwsAccessView; choice: AwsAccessChoice; canEdit: boolean; onChange: (c: AwsAccessChoice) => void }) {
  const toggle = (k: string) =>
    onChange({ ...choice, scopes: choice.scopes.includes(k) ? choice.scopes.filter((x) => x !== k) : [...choice.scopes, k] });
  return (
    <Section title="What CoderHelm may read" description="Each line is the exact read-only IAM actions under it. Tick what your runs need.">
      <fieldset className="divide-y divide-line rounded-xl border border-line bg-raised" data-testid="access-scopes">
        <legend className="sr-only">Read-only scopes</legend>
        {view.scopes.map((s) => {
          const on = choice.scopes.includes(s.key);
          const id = `scope-${s.key}`;
          return (
            <div key={s.key} className="flex gap-3 p-4" data-testid={`scope-${s.key}`}>
              <input
                id={id}
                type="checkbox"
                checked={on}
                disabled={!canEdit}
                onChange={() => toggle(s.key)}
                className="mt-1 h-4 w-4 shrink-0 rounded border-line-strong accent-[var(--color-accent,currentColor)]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor={id} className="font-medium text-fg">
                    {s.name}
                  </label>
                  <StateChip on={on} applied={s.applied} />
                </div>
                <p className="mt-0.5 text-sm text-fg-muted">{s.reads}</p>
                <Disclosure summary={<span className="text-xs">Never, and the exact actions</span>}>
                  <p className="text-sm text-fg-muted">Never: {s.never}</p>
                  {s.statements.map((st, i) => (
                    <p key={i} className="mt-1 wrap-anywhere font-mono text-xs text-fg-secondary">
                      {st.actions.join(", ")}
                      {st.resources.join(",") !== "*" && <span className="text-fg-muted"> on {st.resources.join(", ")}</span>}
                    </p>
                  ))}
                </Disclosure>
              </div>
            </div>
          );
        })}
      </fieldset>
    </Section>
  );
}

function Databases({ view }: { view: AwsAccessView }) {
  return (
    <Section
      title="Named databases or warehouses"
      description="Queried as a read-only database user, through the data source path: each one is a data source, and its role stack names it."
    >
      {view.databases.length ? (
        <ul className="flex flex-wrap gap-2" data-testid="access-databases">
          {view.databases.map((d) => (
            <li key={d.name}>
              <Chip>{`${d.name} (${d.kind})`}</Chip>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-muted">None in this account yet.</p>
      )}
      <p className="mt-2">
        <Link href="/data-sources/connect/aws" className={linkButton}>
          Add a database or warehouse
        </Link>
      </p>
    </Section>
  );
}

function Buckets({ view, choice, canEdit, onChange }: { view: AwsAccessView; choice: AwsAccessChoice; canEdit: boolean; onChange: (c: AwsAccessChoice) => void }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    let b = draft.trim();
    if (b.startsWith("s3://")) b = b.slice("s3://".length);
    while (b.endsWith("/")) b = b.slice(0, -1);
    if (!b) return;
    if (b.length < 3 || b.length > 63 || b !== b.toLowerCase() || b.includes(" ")) {
      setError(`${b} isn't a bucket name.`);
      return;
    }
    if (!choice.buckets.includes(b)) onChange({ ...choice, buckets: [...choice.buckets, b].sort() });
    setDraft("");
    setError(null);
  };
  return (
    <Section title="Named buckets" description="The only way CoderHelm reads objects: name a bucket and it may list and read that bucket's objects, nothing else.">
      {choice.buckets.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2" data-testid="access-buckets">
          {choice.buckets.map((b) => (
            <li key={b} className="inline-flex items-center gap-1 rounded-full border border-line bg-inset py-0.5 pl-2.5 pr-1 font-mono text-xs text-fg">
              {b}
              {!view.applied_buckets.includes(b) && <span className="font-sans text-fg-muted">(not in AWS yet)</span>}
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Remove ${b}`}
                  onClick={() => onChange({ ...choice, buckets: choice.buckets.filter((x) => x !== b) })}
                  className="ml-0.5 rounded-full px-1.5 text-fg-muted hover:bg-control hover:text-fg"
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <label htmlFor="bucket-name" className="sr-only">
            Bucket name
          </label>
          <input
            id="bucket-name"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder="exports-example"
            className={`${monoInputClass} min-w-0 flex-1 sm:max-w-xs`}
          />
          <button type="button" onClick={add} className={secondaryButton}>
            Add bucket
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-bad">
          {error}
        </p>
      )}
    </Section>
  );
}

// ── Add access: pick or paste ────────────────────────────────────────

function AddedAccess({ view, choice, canEdit, onChange }: { view: AwsAccessView; choice: AwsAccessChoice; canEdit: boolean; onChange: (c: AwsAccessChoice) => void }) {
  const [mode, setMode] = useState<"pick" | "paste">("pick");
  // Plain words of statements added since the page loaded (the saved ones come with the view).
  const [checked, setChecked] = useState<AwsAccessStatement[]>([]);
  const words = (c: Statement) =>
    [...view.added, ...checked].find((a) => key(a) === key(c))?.words ?? c.words ?? c.actions.join(", ");
  const appliedKeys = new Set(view.added.filter((a) => a.applied).map(key));
  const add = (list: AwsAccessStatement[]) => {
    const next = [...choice.custom];
    for (const s of list) if (!next.some((c) => key(c) === key(s))) next.push({ actions: s.actions, resources: s.resources, note: s.note });
    onChange({ ...choice, custom: next });
    setChecked((c) => [...c, ...list]);
  };
  return (
    <Section
      title="Add access"
      description="Anything else CoderHelm should read: pick AWS read actions, or paste a statement. Only list, get and describe actions are taken; changes, permissions, secret values and stored data are refused with why."
      id="add-access"
    >
      {choice.custom.length > 0 && (
        <ul className="mb-4 space-y-2" data-testid="access-added">
          {choice.custom.map((c) => (
            <li key={key(c)} className="flex items-start gap-3 rounded-lg border border-line bg-inset p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-fg [overflow-wrap:anywhere]">{words(c)}</p>
                <p className="mt-0.5 wrap-anywhere font-mono text-xs text-fg-muted">
                  {c.actions.join(", ")}
                  {c.resources.join(",") !== "*" && ` on ${c.resources.join(", ")}`}
                </p>
              </div>
              <StateChip on applied={appliedKeys.has(key(c))} />
              {canEdit && (
                <button type="button" className={`${linkButton} shrink-0 text-sm`} onClick={() => onChange({ ...choice, custom: choice.custom.filter((x) => key(x) !== key(c)) })}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="rounded-xl border border-line bg-raised p-4">
          <Segmented
            label="How to add access"
            options={[
              { value: "pick", label: "Pick actions" },
              { value: "paste", label: "Paste a statement" },
            ]}
            value={mode}
            onChange={setMode}
          />
          <div className="mt-4">{mode === "pick" ? <Pick onAdd={add} /> : <Paste onAdd={add} />}</div>
        </div>
      )}
    </Section>
  );
}

function Pick({ onAdd }: { onAdd: (s: AwsAccessStatement[]) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<AwsAccessCatalog["services"]>([]);
  const [service, setService] = useState<AwsAccessCatalog["services"][number] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [resources, setResources] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setFound([]);
      return;
    }
    const t = setTimeout(() => {
      api.awsAccessCatalog(term).then((c) => setFound(c.services)).catch(() => setFound([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  const open = async (prefix: string) => {
    const c = await api.awsAccessCatalog("", prefix).catch(() => null);
    setService(c?.services[0] ?? null);
    setPicked([]);
    setErrors([]);
  };

  const submit = async () => {
    setBusy(true);
    setErrors([]);
    try {
      const r = await api.validateAwsAccess({ actions: picked, resources: resources.split("\n").flatMap((l) => l.split(" ")).map((r) => r.trim()).filter(Boolean) });
      onAdd(r.statements);
      setPicked([]);
      setResources("");
    } catch (e) {
      const body = e instanceof ApiError ? e.body : undefined;
      setErrors(Array.isArray(body?.errors) ? (body!.errors as string[]) : ["That couldn't be checked. Try again."]);
    } finally {
      setBusy(false);
    }
  };

  if (service) {
    const actions = service.actions;
    return (
      <div className="space-y-3" data-testid="access-pick-service">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium text-fg">
            {service.name} <span className="font-mono text-xs text-fg-muted">{service.prefix}</span>
          </p>
          <button type="button" className={linkButton} onClick={() => setService(null)}>
            Another service
          </button>
        </div>
        <ul className="max-h-80 divide-y divide-line overflow-auto rounded-lg border border-line">
          {actions.map((a) => {
            const id = `pick-${a.action}`;
            return (
              <li key={a.action} className="flex items-start gap-2 px-3 py-2">
                <input
                  id={id}
                  type="checkbox"
                  disabled={!a.allowed}
                  checked={picked.includes(a.action)}
                  onChange={() => setPicked((p) => (p.includes(a.action) ? p.filter((x) => x !== a.action) : [...p, a.action]))}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <label htmlFor={id} className={`min-w-0 text-sm ${a.allowed ? "text-fg" : "text-fg-muted"}`}>
                  <span className="font-mono">{a.name}</span>
                  {!a.allowed && a.why && <span className="block text-xs">{a.why}</span>}
                </label>
              </li>
            );
          })}
        </ul>
        <div>
          <label htmlFor="pick-resources" className="mb-1 block text-sm font-medium text-fg">
            Only these resources (optional)
          </label>
          <textarea
            id="pick-resources"
            rows={2}
            value={resources}
            onChange={(e) => setResources(e.target.value)}
            placeholder={`arn:aws:${service.prefix}:us-east-1:123456789012:*`}
            className={`${monoInputClass} min-h-14 w-full resize-y`}
          />
          <p className="mt-1 text-xs text-fg-muted">ARNs or ARN patterns, one per line. Empty means every resource.</p>
        </div>
        {errors.length > 0 && (
          <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-bad">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <button type="button" disabled={!picked.length || busy} onClick={() => void submit()} className={`${primaryButton} ${fullWidthOnPhone}`}>
          {busy ? "Checking…" : `Add ${picked.length || ""} ${picked.length === 1 ? "action" : "actions"}`.replace("  ", " ")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="pick-search" className="mb-1 block text-sm font-medium text-fg">
          Search AWS services and read actions
        </label>
        <input
          id="pick-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="sqs, step functions, DescribeInstances"
          className={`${inputClass} w-full`}
        />
        <p className="mt-1 text-xs text-fg-muted">From AWS&apos;s service authorization reference: only actions AWS marks as list or read.</p>
      </div>
      {found.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line" data-testid="access-pick-results">
          {found.map((s) => (
            <li key={s.prefix}>
              <button type="button" onClick={() => void open(s.prefix)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-inset">
                <span className="min-w-0">
                  <span className="text-sm text-fg">{s.name}</span> <span className="font-mono text-xs text-fg-muted">{s.prefix}</span>
                  {s.actions.length > 0 && (
                    <span className="block truncate font-mono text-xs text-fg-muted">{s.actions.slice(0, 4).map((a) => a.name).join(", ")}</span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-fg-muted">{s.count ?? s.actions.length} reads</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Paste({ onAdd }: { onAdd: (s: AwsAccessStatement[]) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const submit = async () => {
    setBusy(true);
    setErrors([]);
    try {
      const r = await api.validateAwsAccess({ text });
      onAdd(r.statements);
      setText("");
    } catch (e) {
      const body = e instanceof ApiError ? e.body : undefined;
      setErrors(Array.isArray(body?.errors) ? (body!.errors as string[]) : ["That couldn't be checked. Try again."]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <label htmlFor="paste-policy" className="block text-sm font-medium text-fg">
        A policy, a statement, or a list of statements
      </label>
      <textarea
        id="paste-policy"
        rows={7}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'{\n  "Effect": "Allow",\n  "Action": ["sqs:ListQueues", "sqs:GetQueueAttributes"],\n  "Resource": "*"\n}'}
        className={`${monoInputClass} min-h-40 w-full resize-y`}
      />
      {errors.length > 0 && (
        <div role="alert">
          <p className="text-sm font-medium text-bad">Not added:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-bad">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" disabled={!text.trim() || busy} onClick={() => void submit()} className={`${primaryButton} ${fullWidthOnPhone}`}>
        {busy ? "Checking…" : "Check and add"}
      </button>
    </div>
  );
}

// ── A hand-made role ─────────────────────────────────────────────────

function Adopt({ view, choice, canEdit, onChange }: { view: AwsAccessView; choice: AwsAccessChoice; canEdit: boolean; onChange: (c: AwsAccessChoice) => void }) {
  const adopted = !!choice.role && choice.role !== view.connected_role;
  if (!view.adopt.length && !adopted) return null;
  return (
    <Section title="A role made by hand" id="adopt">
      {adopted ? (
        <div className="space-y-2 text-sm" data-testid="access-adopted">
          <p className="text-fg">
            This access goes on <span className="font-mono">{choice.role}</span>, the role your data sources already read through.
          </p>
          <p className="text-fg-muted">
            CoderHelm keeps using it exactly as it is: the same trust policy, which lets only CoderHelm&apos;s account in with your team&apos;s External ID, and the same External ID. The update only adds CoderHelm&apos;s managed policies to it; its own policies stay until you remove them.
          </p>
          {canEdit && (
            <button type="button" className={linkButton} onClick={() => onChange({ ...choice, role: "" })}>
              Use {view.connected_role} instead
            </button>
          )}
        </div>
      ) : (
        view.adopt.map((a) => (
          <div key={a.role} className="space-y-2 rounded-lg border border-line bg-inset p-3 text-sm" data-testid="access-adopt">
            <p className="text-fg">
              <span className="font-mono">{a.role}</span> was made by hand. {a.sources.join(", ")} {a.sources.length === 1 ? "reads" : "read"} through it.
            </p>
            <p className="text-fg-muted">
              CoderHelm can adopt it: this access is then added to that role instead of {view.connected_role}. Its trust policy and External ID carry over unchanged, and nothing on it is deleted or altered except by the update an AWS admin of the account runs, which only adds CoderHelm&apos;s managed policies. Once they cover what its hand-written policies grant, you can remove those yourself.
            </p>
            {canEdit && (
              <button type="button" className={secondaryButton} onClick={() => onChange({ ...choice, role: a.role })}>
                Adopt {a.role}
              </button>
            )}
          </div>
        ))
      )}
    </Section>
  );
}

// ── The update ───────────────────────────────────────────────────────

function Update({ view, dirty, canEdit, onChecked }: { view: AwsAccessView; dirty: boolean; canEdit: boolean; onChecked: (v: AwsAccessView) => void }) {
  const [checking, setChecking] = useState(false);
  const [watching, setWatching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const viewRef = useRef(view);
  viewRef.current = view;

  const check = useCallback(
    async (quiet = false) => {
      setChecking(true);
      if (!quiet) setError(null);
      try {
        const v = await api.checkAwsAccess(view.account);
        onChecked(v);
        if (!v.pending) {
          setWatching(false);
          const n = v.woken ?? 0;
          toast(n > 0 ? `In AWS. ${n} ${n === 1 ? "run that waited for this carries" : "runs that waited for this carry"} on.` : "In AWS. CoderHelm may read it now.");
        } else if (!quiet) {
          setError(v.stack.status && (v.stack.status.includes("FAILED") || v.stack.status.includes("ROLLBACK")) ? `The stack is ${v.stack.status}. Open it in CloudFormation to see why.` : "AWS doesn't hold the update yet.");
        }
      } catch (e) {
        if (!quiet) setError(e instanceof ApiError && e.message ? e.message : "CoderHelm couldn't check. Try again.");
      } finally {
        setChecking(false);
      }
    },
    [view.account, onChecked, toast],
  );

  // After someone opens the update: check every 15 seconds for 5 minutes,
  // and when they come back to this tab.
  useEffect(() => {
    if (!watching) return;
    const started = Date.now();
    const t = setInterval(() => {
      if (Date.now() - started > 5 * 60_000) setWatching(false);
      else if (viewRef.current.pending) void check(true);
    }, 15_000);
    const back = () => document.visibilityState === "visible" && void check(true);
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [watching, check]);

  const status = view.stack.exists
    ? `${view.stack.name}: ${view.stack.status || "found"}${view.stack.checked_at ? `, checked ${timeAgo(view.stack.checked_at)}` : ""}`
    : view.stack.checked_at
      ? `No access stack yet (checked ${timeAgo(view.stack.checked_at)})`
      : "Not checked yet";

  return (
    <Section
      title="Update in AWS"
      id="update"
      description="CoderHelm can't change IAM. An AWS admin of the account applies this, after reading exactly what changes."
      actions={
        canEdit ? (
          <button type="button" onClick={() => void check()} disabled={checking} className={buttonClass("secondary", "sm")}>
            {checking ? "Checking…" : "Check again"}
          </button>
        ) : undefined
      }
    >
      <p className="text-sm text-fg-muted" data-testid="access-stack-status">
        {status}
      </p>
      {dirty && (
        <p className="mt-3 text-sm text-fg-muted">Save your changes to see the update they need.</p>
      )}
      {!dirty && !view.pending && (
        <Callout variant="success" title="AWS holds what is chosen here" live={false}>
          <p>Nothing is waiting for an update.</p>
        </Callout>
      )}
      {!dirty && view.pending && (
        <div className="mt-3 space-y-4" data-testid="access-update">
          <div>
            <p className="font-medium text-fg">What the update changes</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-fg">
              {view.changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          <Disclosure summary="The exact policy diff" defaultOpen>
            <CodeBlock
              code={view.diff.map((l) => `${l.op === " " ? " " : l.op}${l.text}`).join("\n")}
              lang="json"
              diff
              title="CoderHelm's policies on the role"
              maxHeightClass="max-h-96"
              testId="access-diff"
            />
          </Disclosure>
          {view.update.quick_create_url ? (
            <div className="space-y-2">
              <a
                href={view.update.quick_create_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setWatching(true)}
                className={`${primaryButton} ${fullWidthOnPhone} gap-2`}
                data-testid="access-update-link"
              >
                Update in AWS
                <span aria-hidden="true" className="scale-90">
                  <ExternalLinkIcon />
                </span>
                <span className="sr-only"> (opens the AWS console in a new tab)</span>
              </a>
              <p className="text-sm text-fg-muted">
                Opens CloudFormation in account {view.account} with the stack {view.stack.name} filled in. Tick that it creates IAM resources and create it.
              </p>
              <Disclosure summary="Or run one command in AWS CloudShell">
                <CodeBlock code={view.update.command} lang="bash" title="AWS CloudShell" wrap testId="access-command" />
              </Disclosure>
            </div>
          ) : (
            <div className="space-y-2">
              <a
                href={view.update.cloudshell_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setWatching(true)}
                className={`${primaryButton} ${fullWidthOnPhone} gap-2`}
                data-testid="access-update-link"
              >
                Update in AWS
                <span aria-hidden="true" className="scale-90">
                  <ExternalLinkIcon />
                </span>
                <span className="sr-only"> (opens AWS CloudShell in a new tab)</span>
              </a>
              <p className="text-sm text-fg-muted">
                The stack {view.stack.name} is already there, so AWS takes an update, not a second stack. Paste this into AWS CloudShell in account {view.account}:
              </p>
              <CodeBlock code={view.update.command} lang="bash" title="AWS CloudShell" wrap testId="access-command" />
            </div>
          )}
          {watching && <p className="text-sm text-fg-muted" role="status">Checking every 15 seconds while you apply it…</p>}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-bad">
          {error}
        </p>
      )}
    </Section>
  );
}

function Never({ view }: { view: AwsAccessView }) {
  return (
    <aside className="rounded-xl border border-line bg-raised p-4" aria-labelledby="never-heading">
      <h2 id="never-heading" className="font-semibold text-fg">
        Never, whatever is ticked
      </h2>
      <p className="mt-1 text-sm text-fg-muted">The template denies these on the role, so no choice here or edit of the link can grant them.</p>
      <ul className="mt-3 space-y-1.5 text-sm">
        <li className="text-fg">Any change: no write, delete, tag or permissions change</li>
        <li className="text-fg">Secret values, passwords and sign-in tokens</li>
        <li className="text-fg">Objects in a bucket you didn&apos;t name, and rows in a table</li>
      </ul>
      <Disclosure summary={<span className="text-xs">Every action denied ({view.never.length})</span>}>
        <ul className="space-y-1">
          {view.never.map((n) => (
            <li key={n.action} className="text-xs">
              <span className="font-mono text-fg-secondary">{n.action}</span> <span className="text-fg-muted">{n.why}</span>
            </li>
          ))}
        </ul>
      </Disclosure>
    </aside>
  );
}
