"use client";

// Create (screens 07 and 08): a dry run first, checked as the person and as
// the app, so the page can say what will be made, which fields Jira asks
// for, what can't be set, and whether anything stands in the way. Nothing
// exists in Jira or GitHub until "Create". When the tracker makes only some
// tickets, the voyage still exists: the made ones can run, and the rest are
// tried again or kept in CoderHelm only. Nothing is made twice.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Callout } from "@/components/callout";
import { MoreButton } from "@/components/more-button";
import { CheckIcon, XIcon } from "@/components/icons";
import { Section, cardClass } from "@/components/page";
import { Select } from "@/components/select";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { voyagesApi, type CreateRequest, type CreateResult, type Voyage } from "@/lib/voyages";
import { Chip } from "../parts";
import { BusyButton, problemText } from "./shared";

function Row({ label, help, children }: { label: string; help?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-4">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-x-6">
        <div className="min-w-0 flex-1 sm:basis-60">
          <span className="text-sm font-medium text-fg">{label}</span>
          {help && <p className="mt-0.5 max-w-prose text-sm text-fg-muted">{help}</p>}
        </div>
        <div className="min-w-0 sm:w-56 sm:shrink-0">{children}</div>
      </div>
    </div>
  );
}

const Tick = ({ ok }: { ok: boolean }) => (
  <span aria-hidden="true" className={`inline-flex h-3.5 w-3.5 shrink-0 [&_svg]:h-full [&_svg]:w-full ${ok ? "text-good" : "text-bad"}`}>{ok ? <CheckIcon /> : <XIcon />}</span>
);

/** "Story points can’t be set: the field …" as a title and the rest. */
function splitWarning(w: string): { title: string; body: string } {
  const at = w.indexOf(": ");
  if (at < 0 || at > 80) return { title: w, body: "" };
  const body = w.slice(at + 2);
  return { title: w.slice(0, at), body: body.charAt(0).toUpperCase() + body.slice(1) };
}

export function CreateStep({ voyage, onBack }: { voyage: Voyage; onBack: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [dry, setDry] = useState<CreateResult | null>(null);
  const [result, setResult] = useState<CreateResult | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [issueType, setIssueType] = useState("Story");
  const [allMade, setAllMade] = useState(false);
  const [epicMode, setEpicMode] = useState<"new" | "existing">(voyage.settings.tracker?.jira_epic ? "existing" : "new");
  const [epic, setEpic] = useState(voyage.settings.tracker?.jira_epic ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tracker = voyage.settings.tracker ?? {};
  const project = tracker.jira_project ?? "Jira";
  // The dry run checks as the person signed in, who presses Create: name
  // them, not the voyage's owner.
  const [checker, setChecker] = useState("you");
  useEffect(() => {
    let live = true;
    api
      .me()
      .then((m) => {
        const name = (m.name || "").trim().split(/\s+/)[0] || m.github_login || m.email.split("@")[0];
        if (live && name) setChecker(name);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // The dry run; Try again runs it once more.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    voyagesApi
      .createVoyageTickets(voyage.id, { dry_run: true })
      .then((r) => {
        if (!live) return;
        setDry(r);
        setFields(Object.fromEntries(r.fields.filter((f) => f.value).map((f) => [f.id, f.value as string])));
      })
      .catch((e) => live && setError(problemText(e, "The dry run didn't finish. Try again.")));
    return () => {
      live = false;
    };
  }, [voyage.id, attempt]);

  const required = (dry?.fields ?? []).filter((f) => f.required);
  const missing = required.filter((f) => !fields[f.id]);
  const blocked = (dry?.checks ?? []).some((c) => !c.ok);

  const send = (body: CreateRequest, label: string) => {
    setBusy(label);
    setError(null);
    const req: CreateRequest = { fields, issue_type: tracker.jira ? issueType : null, ...body };
    // An epic that already exists is the voyage's setting; the items become its children.
    const wantEpic = tracker.jira && epicMode === "existing" ? epic.trim().toUpperCase() || null : null;
    const first = wantEpic !== (tracker.jira_epic ?? null) && tracker.jira ? voyagesApi.updateVoyageSettings(voyage.id, { ...voyage.settings, tracker: { ...tracker, jira_epic: wantEpic } }) : Promise.resolve(voyage);
    first
      .then(() => voyagesApi.createVoyageTickets(voyage.id, req))
      .then((r) => {
        if (r.not_made.length) {
          setResult(r);
          return;
        }
        toast(body.keep_failed_in_coderhelm ? "The rest stay in CoderHelm only." : r.made.length ? `${r.made.length} tickets made.` : "The voyage is ready.");
        router.push(`/voyages/detail?id=${encodeURIComponent(voyage.id)}`);
      })
      .catch((e) => setError(problemText(e, "Nothing was made. Try again.")))
      .finally(() => setBusy(null));
  };

  if (result && result.not_made.length) {
    const n = result.made.length + result.not_made.length;
    const k = result.not_made.length;
    const ids = result.not_made.map((x) => x.item_id);
    const num = (id: string) => (voyage.items ?? []).find((i) => i.id === id)?.n;
    const titleOf = (id: string) => (voyage.items ?? []).find((i) => i.id === id)?.title ?? id;
    const where = result.not_made[0]?.tracker === "github" ? "GitHub" : "Jira";
    const parent = result.voyage.sync?.parent_key ?? voyage.sync?.parent_key;
    const shown = allMade ? result.made : result.made.slice(0, 3);
    return (
      <div className="mt-8" data-testid="create-partial">
        <Callout
          variant="error"
          title={`${result.made.length} of ${n} tickets were made. ${k} ${k === 1 ? "wasn’t" : "weren’t"}.`}
          actions={
            <>
              <button type="button" disabled={!!busy} onClick={() => send({ items: ids, start: true }, "retry")} className={buttonClass("primary", "sm")}>
                {busy === "retry" ? "Trying…" : `Try the ${k} again`}
              </button>
              <button type="button" disabled={!!busy} onClick={() => send({ items: ids, keep_failed_in_coderhelm: true, start: true }, "keep")} className={buttonClass("secondary", "sm")}>
                Keep {k === 1 ? "it" : "them"} in CoderHelm only
              </button>
              <button type="button" disabled={!!busy} onClick={() => setResult(null)} className={buttonClass("ghost", "sm")}>Change the fields</button>
            </>
          }
        >
          <p className="text-fg-secondary">
            The voyage exists and the {result.made.length} can run. The {k} stay in CoderHelm until they are made; nothing is lost and nothing is made twice.
          </p>
        </Callout>
        {error && <p className="mt-3 text-sm text-bad" role="alert">{error}</p>}
        <Section title="Not made">
          <ul className="divide-y divide-line rounded-lg border border-bad-line bg-surface" data-testid="not-made">
            {result.not_made.map((x) => (
              <li key={x.item_id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-fg"><Tick ok={false} />{[num(x.item_id), x.title].filter(Boolean).join(" ")}</p>
                  <p className="mt-0.5 pl-6 text-xs text-fg-muted">{where} said: {x.reason}</p>
                </div>
                <Chip tone="bad">Not made</Chip>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Made">
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="made">
            {shown.map((x) => (
              <li key={x.item_id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="flex min-w-0 items-center gap-2 text-fg"><Tick ok />{x.key} {titleOf(x.item_id)}</span>
                <Chip tone="good">{x.linked ? "Linked" : "Made"}</Chip>
              </li>
            ))}
            {(result.made.length > 3 || parent) && (
              <li className="flex flex-wrap items-center gap-x-2 px-4 py-2.5 text-xs text-fg-muted">
                <MoreButton hidden={result.made.length - 3} noun="ticket" open={allMade} onToggle={() => setAllMade((v) => !v)} testId="made-more" />
                {parent ? <span>Plus the epic {parent}</span> : null}
              </li>
            )}
          </ul>
        </Section>
      </div>
    );
  }

  if (!dry) {
    return error ? (
      <div className="mt-8">
        <Callout
          variant="error"
          title="The dry run didn't finish"
          testId="dry-run-problem"
          actions={<button type="button" onClick={() => setAttempt((n) => n + 1)} className={buttonClass("secondary", "sm")} data-testid="dry-run-retry">Try again</button>}
        >
          <p>{error}</p>
        </Callout>
      </div>
    ) : (
      <div className="mt-8 space-y-3" aria-busy="true" data-testid="dry-run-loading">
        <p className="text-sm text-fg-muted">Checking what will be made, as you and as CoderHelm…</p>
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const warnings = dry.warnings.map(splitWarning);
  return (
    <div className="mt-8" data-testid="create-step">
      {tracker.jira && (
        <Section title="Jira" description={`Checked against ${project} just now, as ${checker}.`} className="!mt-0">
          <div className="min-w-0 divide-y divide-line rounded-lg border border-line bg-surface" data-testid="jira-mapping">
            <Row label="Jira project">
              <p className="text-sm text-fg sm:pt-1.5">{project}</p>
            </Row>
            <Row label="The voyage becomes" help="A new epic. Or pick an epic you already have.">
              <Select
                aria-label="The voyage becomes"
                value={epicMode}
                onChange={(x) => setEpicMode(x as "new" | "existing")}
                options={[{ value: "new", label: "A new epic" }, { value: "existing", label: "An epic I have" }]}
                className="w-full"
              />
              {epicMode === "existing" && <input aria-label="Epic key" value={epic} onChange={(e) => setEpic(e.target.value)} placeholder={`${project}-500`} className={`${inputClass} mt-2`} />}
            </Row>
            <Row label="Each item becomes">
              <Select aria-label="Each item becomes" value={issueType} onChange={(x) => setIssueType(x)} options={["Story", "Task", "Bug"].map((t) => ({ value: t, label: t }))} className="w-full" />
            </Row>
            <Row label="Sprint" help="Navigator suggests which items fit the current sprint after they are made.">
              <p className="text-sm text-fg sm:pt-1.5">Backlog</p>
            </Row>
            {required.length > 0 && (
              <Row
                label="Required fields"
                help={
                  <>
                    {project} asks for{" "}
                    {required.map((f, i) => (
                      <span key={f.id}>
                        {i > 0 && (i === required.length - 1 ? " and " : ", ")}
                        <code className="rounded bg-control px-1 py-px font-mono text-code-inline text-fg">{f.name}</code>
                      </span>
                    ))}{" "}
                    on a {issueType.toLowerCase()}.
                  </>
                }
              >
                <div className="space-y-2">
                  {required.map((f) =>
                    f.options?.length ? (
                      <Select
                        key={f.id}
                        aria-label={f.name}
                        value={fields[f.id] ?? ""}
                        placeholder={`${f.name}…`}
                        onChange={(x) => setFields((all) => ({ ...all, [f.id]: x }))}
                        options={f.options.map((o) => ({ value: o, label: `${f.name}: ${o}` }))}
                        className="w-full"
                      />
                    ) : (
                      <input key={f.id} aria-label={f.name} value={fields[f.id] ?? ""} placeholder={f.name} onChange={(e) => setFields((all) => ({ ...all, [f.id]: e.target.value }))} className={inputClass} />
                    ),
                  )}
                </div>
              </Row>
            )}
          </div>
        </Section>
      )}
      {tracker.github && (
        <Section title="GitHub" className={tracker.jira ? "" : "!mt-0"}>
          <div className="min-w-0 divide-y divide-line rounded-lg border border-line bg-surface">
            <Row label="The voyage becomes" help="A parent issue with a sub-issue per item, and “blocked by” for the order.">
              <p className="text-sm text-fg sm:pt-1.5">{tracker.github_parent ? `Issue #${tracker.github_parent}` : `A new issue in ${tracker.github_repo ?? voyage.repos?.[0] ?? "the first repo"}`}</p>
            </Row>
            {tracker.github_milestone && (
              <Row label="Milestone">
                <p className="text-sm text-fg sm:pt-1.5">{tracker.github_milestone}</p>
              </Row>
            )}
          </div>
        </Section>
      )}
      {!tracker.jira && !tracker.github && (
        <Callout variant="neutral" live={false} title="Nothing is made outside CoderHelm">
          <p className="text-fg-secondary">The voyage lives only in CoderHelm and its items get HELM keys. You can add Jira or GitHub issues later; nothing is deleted when you do.</p>
        </Callout>
      )}
      {warnings.map((w) => (
        <div key={w.title} className="mt-4">
          <Callout variant="warning" title={w.title} live={false}>
            {w.body && <p className="text-fg-secondary">{w.body}</p>}
          </Callout>
        </div>
      ))}
      <Section title="Before it creates anything">
        <div className={cardClass} data-testid="pre-checks">
          <ul className="space-y-1.5 text-sm">
            {dry.checks.map((c) => (
              <li key={c.text} className="flex items-start gap-2 text-fg">
                <span className="mt-1 flex"><Tick ok={c.ok} /></span>
                <span>
                  {c.text}
                  {c.why && <span className="block text-xs text-fg-muted">{c.why}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Section>
      {error && (
        <div className="mt-4">
          <Callout variant="error"><p>{error}</p></Callout>
        </div>
      )}
      <div className="mt-8 flex flex-wrap items-center justify-end gap-2">
        {missing.length > 0 && <p className="mr-auto text-xs text-fg-muted">Pick {missing.map((f) => f.name).join(" and ")} first.</p>}
        <button type="button" onClick={onBack} className={buttonClass("ghost", "md")}>Back</button>
        <BusyButton busy={busy === "create"} busyLabel="Creating" variant="secondary" disabled={!!busy || blocked || missing.length > 0} onClick={() => send({ start: false }, "create")} data-testid="create-only">
          Create, don’t start
        </BusyButton>
        <BusyButton busy={busy === "start"} busyLabel="Creating" disabled={!!busy || blocked || missing.length > 0} onClick={() => send({ start: true }, "start")} data-testid="create-start">
          Create and start
        </BusyButton>
      </div>
    </div>
  );
}
