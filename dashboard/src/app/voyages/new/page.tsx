"use client";

// New voyage: Describe it, Review the breakdown, Create. Without `?id=` it
// is the first step, with three ways in (an idea, a spec or files, tickets;
// `?way=`, an idea when missing). `?template=` starts it shaped by a voyage
// template: its milestones, checks and gates shown, its title as the name. Once a draft exists the address carries its id, and the step
// comes from the voyage's state: describing, reading, the breakdown review
// (`&tab=order|coverage`), and Create (`&step=create`). A voyage past
// Create opens on its own page.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Callout } from "@/components/callout";
import { Page, PageHeader } from "@/components/page";
import { Skeleton } from "@/components/skeleton";
import { Tabs } from "@/components/tabs";
import { buttonClass } from "@/components/ui";
import { voyagesApi, type Voyage, type VoyageTemplate } from "@/lib/voyages";
import { Breakdown, type BreakdownTab } from "../breakdown/breakdown";
import { HealthPill } from "../parts";
import { MadeFromPlanLine } from "../from-plan";
import { CreateStep } from "./create";
import { FromEpic } from "./from-epic";
import { SpecForm, TicketsForm } from "./describe";
import { IdeaFlow } from "./idea";
import { Reading } from "./reading";
import { Steps, problemText } from "./shared";
import { TemplateShape } from "./template-shape";

type Way = "idea" | "spec" | "tickets";
const LEADS: Record<Way, string> = {
  idea: "Start from a sentence, rough notes or what was said on a call. CoderHelm reads your code first, then asks only what it can’t find out.",
  spec: "Give CoderHelm what you have. It reads everything together with your code before proposing anything.",
  tickets: "Start from a Jira epic or tickets, or GitHub issues. They are linked, not copied, and their links become the order.",
};

export default function NewVoyagePage() {
  return (
    <Suspense fallback={<Loading />}>
      <NewVoyage />
    </Suspense>
  );
}

function Loading() {
  return (
    <Page>
      <PageHeader title="New voyage" />
      <div className="mt-6 space-y-3" aria-busy="true">
        <Skeleton className="h-6 w-80" />
        <Skeleton className="h-72 w-full" />
      </div>
    </Page>
  );
}

function NewVoyage() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const way = (["idea", "spec", "tickets"].includes(params.get("way") ?? "") ? params.get("way") : "idea") as Way;
  const tab = (["order", "coverage"].includes(params.get("tab") ?? "") ? params.get("tab") : "outline") as BreakdownTab;
  const step = params.get("step");
  const template = params.get("template");
  const [voyage, setVoyage] = useState<Voyage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<VoyageTemplate[] | null>(null);
  const known = useRef<string | null>(null);
  // The template: the draft's own once there is one, else the address's.
  const templateId = voyage ? voyage.template || null : template;
  useEffect(() => {
    if (!templateId || templates) return;
    voyagesApi
      .listVoyageTemplates()
      .then((t) => setTemplates(t.templates))
      .catch(() => setTemplates([]));
  }, [templateId, templates]);
  const tpl = templateId ? templates?.find((t) => t.id === templateId) ?? null : null;
  const unknownTemplate = !!templateId && !voyage && templates !== null && !tpl;
  // The forms start from the template (its title as the name): wait for it.
  const templateLoading = !!templateId && templates === null;

  const load = useCallback(() => {
    if (!id) return;
    setError(null);
    voyagesApi
      .getVoyage(id)
      .then((v) => {
        known.current = v.id;
        setVoyage(v);
      })
      .catch((e) => setError(problemText(e, "This voyage didn't load.")));
  }, [id]);

  useEffect(() => {
    if (!id) {
      setVoyage(null);
      known.current = null;
      return;
    }
    if (known.current === id) return; // made on this page: already here
    load();
  }, [id, load]);

  // Reading and creating move by themselves: look again every few seconds.
  const moving = voyage && ((voyage.state === "reading" && !voyage.reading?.stopped) || voyage.state === "creating");
  useEffect(() => {
    if (!moving || !voyage) return;
    const t = setInterval(() => {
      voyagesApi.getVoyage(voyage.id).then(setVoyage).catch(() => {});
    }, 2500);
    return () => clearInterval(t);
  }, [moving, voyage]);

  // Past Create, the voyage has its own page.
  const past = voyage && !["describing", "reading", "breakdown", "creating"].includes(voyage.state) && step !== "create";
  useEffect(() => {
    if (past && voyage) router.replace(`/voyages/detail?id=${encodeURIComponent(voyage.id)}`);
  }, [past, voyage, router]);

  /** A draft was made on this page: keep it in the address without reloading. */
  const adopt = (v: Voyage, extra = "") => {
    known.current = v.id;
    setVoyage(v);
    router.replace(`/voyages/new?id=${encodeURIComponent(v.id)}${extra}`, { scroll: false });
  };

  if (error) {
    return (
      <Page>
        <PageHeader title="New voyage" />
        <div className="mt-6">
          <Callout variant="error" title="This voyage didn't load" actions={<button type="button" onClick={load} className={buttonClass("secondary", "sm")}>Try again</button>}>
            <p className="text-fg-secondary">{error}</p>
          </Callout>
        </div>
      </Page>
    );
  }
  if (id && (!voyage || voyage.id !== id)) return <Loading />;

  // ── Describe it ───────────────────────────────────────────────────
  if (!voyage || voyage.state === "describing") {
    const draftWay: Way = voyage ? ((voyage.sources ?? []).some((s) => s.kind === "idea") || (voyage.turns ?? []).length ? "idea" : (voyage.sources ?? []).some((s) => s.kind === "jira" || s.kind === "github") ? "tickets" : "spec") : way;
    const shown = voyage ? draftWay : way;
    // The template goes along to the idea and the spec, not to tickets (their own links are the order).
    const withTemplate = template && !voyage && tpl ? `&template=${encodeURIComponent(template)}` : "";
    const wayTabs = (
      <Tabs
        label="Ways to start"
        value={shown}
        className=""
        items={[
          { value: "idea", label: "From an idea", href: `/voyages/new?way=idea${withTemplate}` },
          { value: "spec", label: "From a spec or files", href: `/voyages/new?way=spec${withTemplate}` },
          { value: "tickets", label: "From tickets", href: "/voyages/new?way=tickets" },
        ]}
      />
    );
    return (
      <Page narrow={shown !== "idea"} testId="new-voyage">
        <PageHeader title="New voyage" crumb={false} lead={LEADS[shown]} />
        <div className="mt-6">
          <Steps at={1} />
        </div>
        {wayTabs && <div className="mt-6">{wayTabs}</div>}
        {unknownTemplate && (
          <div className="mt-6">
            <Callout variant="warning" title="That template isn't available" actions={<Link href={`/voyages/new?way=${shown}`} className={buttonClass("secondary", "sm")}>Start without it</Link>}>
              <p className="text-fg-secondary">Only voyage templates shape a voyage. Pick one from Templates on the Voyages page, or start without one.</p>
            </Callout>
          </div>
        )}
        {tpl && shown !== "tickets" && (
          <div className="mt-6">
            <TemplateShape template={tpl} leave={voyage ? undefined : `/voyages/new?way=${shown}`} />
          </div>
        )}
        {templateLoading && <Skeleton className="mt-6 h-72 w-full" />}
        {!unknownTemplate && !templateLoading && shown === "idea" && <IdeaFlow voyage={voyage} template={voyage ? null : tpl} onChange={(v) => (voyage ? setVoyage(v) : adopt(v))} onRead={(v) => adopt(v)} />}
        {!unknownTemplate && !templateLoading && shown === "spec" && (
          <div className="mt-6">
            <SpecForm key={tpl?.id ?? "none"} draft={voyage} template={voyage ? null : tpl} onDraft={(v) => adopt(v, "&way=spec")} onRead={(v) => adopt(v)} />
          </div>
        )}
        {shown === "tickets" && (
          <div className="mt-6">
            <TicketsForm onRead={(v) => adopt(v)} />
          </div>
        )}
      </Page>
    );
  }

  // ── Reading ───────────────────────────────────────────────────────
  if (voyage.state === "reading") {
    return (
      <Page testId="new-voyage">
        <PageHeader
          eyebrow="New voyage"
          title={voyage.title}
          crumb={false}
          lead={voyage.reading?.stopped && voyage.reading.stopped.kind !== "repo_missing" ? "CoderHelm stopped reading on something only you can settle. Nothing is created until you review it." : "CoderHelm is reading the spec with your code. Nothing is created until you review it."}
        />
        <div className="mt-6">
          <Steps at={2} />
        </div>
        <Reading voyage={voyage} onChange={setVoyage} />
      </Page>
    );
  }

  // ── Create ────────────────────────────────────────────────────────
  if (step === "create" || voyage.state === "creating") {
    const items = (voyage.items ?? []).length;
    const t = voyage.settings.tracker ?? {};
    const ids = new Set((voyage.items ?? []).map((i) => i.id));
    const links = (voyage.items ?? []).reduce((n, i) => n + (i.depends_on ?? []).filter((d) => ids.has(d.item)).length, 0);
    const lead = t.jira
      ? `${items} items become an epic and ${items} stories in ${t.jira_project ?? "Jira"}, with ${links} “blocks” ${links === 1 ? "link" : "links"} for the order.`
      : t.github
        ? `${items} items become sub-issues of one parent issue, with ${links} “blocked by” ${links === 1 ? "link" : "links"} for the order.`
        : `${items} items stay in CoderHelm, with their order.`;
    return (
      <Page narrow testId="new-voyage">
        <PageHeader eyebrow="New voyage · Create" title={voyage.title} crumb={false} lead={lead} />
        <div className="mt-6">
          <Steps at={3} />
        </div>
        <CreateStep voyage={voyage} onBack={() => router.push(`/voyages/new?id=${encodeURIComponent(voyage.id)}`)} />
      </Page>
    );
  }

  // ── A voyage CoderHelm brought in from a Jira epic ────────────────
  // Its items are the epic's issues, kept in step with Jira; nothing was
  // made and nothing runs until someone presses Start.
  if (voyage.state === "breakdown" && voyage.from_jira_epic && voyage.settings.tracker?.jira_epic) {
    return <FromEpic voyage={voyage} tab={tab} onChange={setVoyage} onStarted={(v) => router.push(`/voyages/detail?id=${encodeURIComponent(v.id)}`)} />;
  }

  // ── Review the breakdown ──────────────────────────────────────────
  const ms = (voyage.milestones ?? []).length;
  const its = (voyage.items ?? []).filter((i) => i.state !== "dropped").length;
  const srcs = (voyage.sources ?? []).length;
  const t = voyage.settings.tracker ?? {};
  const lines = t.jira && t.github ? "a “blocks” link in Jira and “blocked by” in GitHub" : t.jira ? "a “blocks” link in Jira" : t.github ? "“blocked by” in GitHub" : "";
  const lead =
    tab === "order"
      ? `Drag from one item to another to add an order, or pick one and then the other. Click a line to remove it. Each line becomes an order rule${lines ? `, and ${lines}` : ""}.`
      : `${ms} ${ms === 1 ? "milestone" : "milestones"} and ${its} items from ${srcs} ${srcs === 1 ? "source" : "sources"}. Edit anything; nothing exists outside CoderHelm until you press Create.`;
  const reread = () => voyagesApi.readVoyage(voyage.id).then(setVoyage).catch((e) => setError(problemText(e, "Reading didn't start.")));
  return (
    <Page testId="new-voyage">
      <PageHeader
        eyebrow={
          voyage.made_from_plan ? (
            <>
              New voyage · Review the breakdown · <MadeFromPlanLine from={voyage.made_from_plan} />
            </>
          ) : (
            "New voyage · Review the breakdown"
          )
        }
        title={voyage.title}
        crumb={false}
        status={<HealthPill state="describing" />}
        lead={lead}
        actions={
          <>
            <button type="button" onClick={() => void reread()} className={`${buttonClass("secondary", "md")} whitespace-nowrap`}>Read the spec again</button>
            <button type="button" onClick={() => router.push(`/voyages/new?id=${encodeURIComponent(voyage.id)}&step=create`)} className={`${buttonClass("primary", "md")} whitespace-nowrap`} data-testid="go-create">
              Create voyage
            </button>
          </>
        }
      />
      <div className="mt-6">
        <Steps at={2} />
      </div>
      <Breakdown voyage={voyage} tab={tab} onChange={setVoyage} />
    </Page>
  );
}
