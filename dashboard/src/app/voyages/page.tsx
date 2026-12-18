"use client";

// Voyages: bigger pieces of work CoderHelm runs from an idea, a spec or
// tickets (screen 01 of the Voyages spec). Across the top, who has room this
// week; then the voyages in priority order (drag, or the arrow keys on a
// row's number, to change it: a higher voyage gets free slots first), each
// with its health, what needs someone, progress by state and the forecast;
// then what finished in the last 30 days. No voyage yet: screen 02. With
// Jira connected, the team's open epics come in as voyages that wait for
// Start: while CoderHelm reads them the page says so instead of screen 02,
// and it opens on Planning while they are all that is there.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Callout } from "@/components/callout";
import { Modal } from "@/components/modal";
import { Page, PageHeader, Section } from "@/components/page";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { discoveryNote, firstTab, keepLooking, pageView } from "@/lib/jira-epics";
import { voyagesApi, type TemplateList, type VoyageList, type VoyageSummary } from "@/lib/voyages";
import { CapacityStrip } from "./list/capacity";
import { FirstVoyage, ReadingEpics, TemplateCards } from "./list/empty";
import { DoneRecently, VoyageRows } from "./list/rows";
import { PlusIcon } from "./parts";

type Tab = "active" | "planning" | "done" | "archived";
const TABS: { value: Tab; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "planning", label: "Planning" },
  { value: "done", label: "Done" },
  { value: "archived", label: "Archived" },
];
const LEAD = "Bigger pieces of work that CoderHelm runs from an idea or a spec: broken into items, put in order, worked by the cloud, laptops and people, and kept on track.";

export default function VoyagesPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Voyages />
    </Suspense>
  );
}

function ListSkeleton() {
  return (
    <Page>
      <PageHeader title="Voyages" lead={LEAD} />
      <div className="mt-6 space-y-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </Page>
  );
}

function Voyages() {
  const params = useSearchParams();
  const router = useRouter();
  const named = TABS.find((t) => t.value === params.get("tab"))?.value;
  const tab = (named ?? "active") as Tab;
  const [list, setList] = useState<VoyageList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateList["templates"]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [say, setSay] = useState("");
  const { toast } = useToast();

  const load = useCallback(() => {
    setError(null);
    voyagesApi
      .listVoyages({ tab })
      .then(setList)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "The voyages didn't load."));
  }, [tab]);
  useEffect(load, [load]);
  // While CoderHelm reads the team's Jira epics, look again every few seconds.
  const looking = keepLooking(list?.jira_epics);
  useEffect(() => {
    if (!looking) return;
    const t = setInterval(() => {
      voyagesApi.listVoyages({ tab }).then(setList).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [looking, tab]);
  // No tab in the address, nothing active and voyages waiting in Planning
  // (the epics brought in from Jira): open on Planning.
  useEffect(() => {
    if (!named && list && tab === "active" && firstTab(list.counts) === "planning") {
      router.replace("/voyages?tab=planning", { scroll: false });
    }
  }, [named, list, tab, router]);
  useEffect(() => {
    voyagesApi.listVoyageTemplates().then((t) => setTemplates(t.templates)).catch(() => setTemplates([]));
  }, []);

  const reorder = (order: string[], v: VoyageSummary, to: number) => {
    if (!list) return;
    const before = list;
    const byId = new Map(list.voyages.map((x) => [x.id, x]));
    setList({ ...list, voyages: order.map((id, k) => ({ ...byId.get(id)!, priority: k + 1 })) });
    setSay(`${v.title} is now ${to + 1} of ${order.length}.`);
    voyagesApi
      .setVoyagePriority({ order })
      .then((next) => setList((cur) => (cur ? { ...cur, voyages: next.voyages } : next)))
      .catch(() => {
        setList(before);
        toast("The new order wasn't saved. Try again.", "error");
      });
  };

  const view = list ? pageView(list.counts, list.voyages.length, list.jira_epics) : null;
  const empty = view === "first";
  const reading = view === "reading";
  const note = list && view === "list" ? discoveryNote(list.jira_epics) : null;
  const canStart = true;

  const actions = view === "list" && list ? (
    <>
      <button type="button" onClick={() => setShowTemplates(true)} className={`${buttonClass("secondary", "md")} whitespace-nowrap`}>
        Templates
      </button>
      <Link href="/voyages/new" className={`${buttonClass("primary", "md")} whitespace-nowrap`}>
        <span className="-ml-0.5 mr-1.5 inline-flex"><PlusIcon /></span>
        New voyage
      </Link>
    </>
  ) : undefined;

  return (
    <Page testId="voyages-page">
      <PageHeader title="Voyages" lead={empty ? undefined : LEAD} actions={actions} />
      {error && (
        <div className="mt-6">
          <Callout variant="error" title="The voyages didn't load" actions={<button type="button" onClick={load} className={buttonClass("secondary", "sm")}>Try again</button>}>
            <p className="text-fg-secondary">{error}</p>
          </Callout>
        </div>
      )}
      {!list && !error && (
        <div className="mt-6 space-y-3" aria-busy="true">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {empty && <FirstVoyage templates={templates} canStart={canStart} />}
      {reading && <ReadingEpics />}
      {list && view === "list" && (
        <>
          <div className="mt-6">
            <CapacityStrip tiles={list.capacity} />
          </div>
          {note && (
            <div className="mt-6" data-testid="epics-note">
              <Callout variant={note.tone} title={note.title}>
                <p className="text-fg-secondary">{note.text}</p>
              </Callout>
            </div>
          )}
          <section className="mt-10 min-w-0" aria-label="Voyages">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="group" aria-label="Show voyages" className="flex flex-wrap gap-2">
                {TABS.map((t) => {
                  const on = t.value === tab;
                  const n = list.counts[t.value];
                  return (
                    <button
                      key={t.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => router.replace(t.value === "active" ? "/voyages" : `/voyages?tab=${t.value}`, { scroll: false })}
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-sm max-md:min-h-11 ${on ? "border-transparent bg-inverse font-medium text-fg-inverse" : "border-line-strong text-fg-secondary hover:bg-control hover:text-fg"} ${focusRing}`}
                    >
                      {t.label}
                      {n > 0 && <span className={`text-xs text-numeric ${on ? "" : "text-fg-muted"}`}>{n}</span>}
                    </button>
                  );
                })}
              </div>
              {tab === "active" && list.can_reorder && list.voyages.length > 1 && (
                <p className="text-xs text-fg-muted">Order is priority: a higher voyage gets free slots first. Drag to change.</p>
              )}
            </div>
            <div className="mt-3">
              {list.voyages.length ? (
                <VoyageRows voyages={list.voyages} ranked={tab === "active"} canReorder={list.can_reorder} onReorder={reorder} />
              ) : (
                <div className="rounded-lg border border-line bg-surface px-4 py-6 text-center text-sm text-fg-muted" data-testid="tab-empty">
                  {tab === "planning" ? "Nothing being planned." : tab === "done" ? "No voyage has finished yet." : tab === "archived" ? "Nothing archived. Archive hides a voyage and keeps everything." : "No voyage is running."}
                </div>
              )}
            </div>
            <p className="sr-only" aria-live="polite" data-testid="reorder-say">{say}</p>
          </section>
          {tab === "active" && list.done_recently.length > 0 && (
            <Section title="Done recently">
              <DoneRecently voyages={list.done_recently} />
            </Section>
          )}
        </>
      )}
      <Modal open={showTemplates} onOpenChange={setShowTemplates} title="Start from a template" description="Milestones, item shapes, checks and gates to start from. You review everything before anything is made." wide="xl">
        {templates.length ? <TemplateCards templates={templates} /> : <p className="text-sm text-fg-muted">No templates yet.</p>}
      </Modal>
    </Page>
  );
}
