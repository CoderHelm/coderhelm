"use client";

// Voyages: bigger pieces of work CoderHelm runs from an idea, a spec or
// tickets (screen 01 of the Voyages spec). Across the top, who has room this
// week; then the voyages on the shared list (toolbar, rows, skeleton, empty
// and error states, "Load more"), a page at a time from the server: Active
// in priority order (drag, or the arrow keys on a row's number, to change
// it: a higher voyage gets free slots first), Planning, Done and Archived,
// each with its count; then what finished in the last 30 days. No voyage
// yet: screen 02. With Jira connected, the team's open epics come in as
// voyages that wait for Start: while CoderHelm reads them the page says so
// instead of screen 02, and it opens on Planning while they are all that is
// there.

import Link from "next/link";
import { useKept } from "@/lib/kept";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Callout } from "@/components/callout";
import { ListEmpty, ListError, ListSkeleton, ListToolbar, LoadMore } from "@/components/list";
import { Modal } from "@/components/modal";
import { Page, PageHeader, Section } from "@/components/page";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import { discoveryNote, firstTab, keepLooking, pageView } from "@/lib/jira-epics";
import { voyagesApi, type CapacityTile, type TemplateList, type VoyageSummary } from "@/lib/voyages";
import { CapacityStrip } from "./list/capacity";
import { FirstVoyage, ReadingEpics, TemplateCards } from "./list/empty";
import { DoneRecently, VoyageRows } from "./list/rows";
import { useVoyages } from "./list/use-voyages";
import { PlusIcon } from "./parts";
import { VoyageHands, voyageRowMenu, type HandsWhat } from "./voyage-menu";

type Tab = "active" | "planning" | "done" | "archived";
const TABS: { value: Tab; label: string; tone?: "live" | "waiting" | "success" }[] = [
  { value: "active", label: "Active", tone: "live" },
  { value: "planning", label: "Planning", tone: "waiting" },
  { value: "done", label: "Done", tone: "success" },
  { value: "archived", label: "Archived" },
];
const LEAD = "Bigger pieces of work that CoderHelm runs from an idea or a spec: broken into items, put in order, worked by the cloud, laptops and people, and kept on track.";

const EMPTY: Record<Tab, { title: string; text: string }> = {
  active: { title: "No voyage is running", text: "A voyage moves here when someone starts it." },
  planning: { title: "Nothing being planned", text: "New voyages and the epics brought in from Jira wait here until someone starts them." },
  done: { title: "No voyage has finished yet", text: "Finished voyages stay here with what they took." },
  archived: { title: "Nothing archived", text: "Archive hides a voyage and keeps everything." },
};

export default function VoyagesPage() {
  return (
    <Suspense fallback={<Shell />}>
      <Voyages />
    </Suspense>
  );
}

/** The page before anything is read: the header, the strip's and the list's shapes. */
function Shell() {
  return (
    <Page>
      <PageHeader title="Voyages" lead={LEAD} />
      <CapacitySkeleton />
      <div className="mt-10">
        <ListSkeleton rows={6} label="Loading voyages" />
      </div>
    </Page>
  );
}

function CapacitySkeleton() {
  return (
    <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5" aria-hidden="true" data-testid="capacity-skeleton">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className={`bg-surface px-4 py-3 ${i === 4 ? "max-sm:col-span-2" : ""}`}>
          <Skeleton className="h-3 w-16" />
          <Skeleton className="mt-2 h-5 w-10" />
          <Skeleton className="mt-2 h-2.5 w-24" />
        </div>
      ))}
    </div>
  );
}

/** Who has room this week: read on its own, so the list never waits on it. */
function Capacity() {
  const [tiles, setTiles] = useKept<CapacityTile[] | null>("voyages-capacity", null);
  useEffect(() => {
    voyagesApi
      .voyageCapacity()
      .then((c) => setTiles(c.capacity))
      .catch(() => setTiles([]));
  }, []);
  if (tiles === null) return <CapacitySkeleton />;
  if (!tiles.length) return null;
  return (
    <div className="mt-6">
      <CapacityStrip tiles={tiles} />
    </div>
  );
}

function Voyages() {
  const params = useSearchParams();
  const router = useRouter();
  const named = TABS.find((t) => t.value === params.get("tab"))?.value;
  const tab = (named ?? "active") as Tab;
  const q = (params.get("q") ?? "").trim();
  const { data, stale, loading, error, more, loadMore, replace, reload, refresh, look, at } = useVoyages(tab, q);
  const list = data?.list ?? null;
  const [templates, setTemplates] = useState<TemplateList["templates"]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  // A row menu's dialog: change the owner, give items, Run on.
  const [hands, setHands] = useState<{ id: string; what: HandsWhat } | null>(null);
  const [say, setSay] = useState("");
  const { toast } = useToast();

  const go = (next: { tab?: Tab; q?: string }, replaceHistory = false) => {
    const p = new URLSearchParams(params.toString());
    const t = next.tab ?? tab;
    const words = next.q ?? q;
    if (t === "active") p.delete("tab");
    else p.set("tab", t);
    if (words) p.set("q", words);
    else p.delete("q");
    const s = p.toString();
    const url = `/voyages${s ? `?${s}` : ""}`;
    if (replaceHistory) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };

  // While CoderHelm reads the team's Jira epics, look again every few seconds.
  const looking = keepLooking(list?.jira_epics);
  useEffect(() => {
    if (!looking) return;
    const t = setInterval(() => void look(), 4000);
    return () => clearInterval(t);
  }, [looking, look]);
  // No tab in the address, nothing active and voyages waiting in Planning
  // (the epics brought in from Jira): open on Planning.
  const toPlanning = !named && !q && !stale && !!list && tab === "active" && firstTab(list.counts) === "planning";
  useEffect(() => {
    if (toPlanning) router.replace("/voyages?tab=planning", { scroll: false });
  }, [toPlanning, router]);
  useEffect(() => {
    voyagesApi.listVoyageTemplates().then((t) => setTemplates(t.templates)).catch(() => setTemplates([]));
  }, []);

  const reorder = (order: string[], v: VoyageSummary, to: number) => {
    if (!list) return;
    const before = list.voyages;
    const byId = new Map(list.voyages.map((x) => [x.id, x]));
    replace(order.map((id, k) => ({ ...byId.get(id)!, priority: k + 1 })), at);
    setSay(`${v.title} is now ${to + 1} of ${order.length}.`);
    voyagesApi
      .setVoyagePriority({ order })
      .then((next) => {
        // The server answers its first page; keep the rows loaded past it.
        const fresh = new Map(next.voyages.map((x) => [x.id, x]));
        replace(order.map((id) => fresh.get(id) ?? byId.get(id)!), at);
      })
      .catch(() => {
        replace(before, at);
        toast("The new order wasn't saved. Try again.", "error");
      });
  };

  const view = list && !stale ? pageView(list.counts, list.voyages.length, list.jira_epics) : null;
  const note = list && view === "list" ? discoveryNote(list.jira_epics) : null;

  const actions = view === "first" || view === "reading" ? undefined : (
    <>
      <button type="button" onClick={() => setShowTemplates(true)} className={`${buttonClass("secondary", "md")} whitespace-nowrap`}>
        Templates
      </button>
      <Link href="/voyages/new" className={`${buttonClass("primary", "md")} whitespace-nowrap`}>
        <span className="-ml-0.5 mr-1.5 inline-flex">
          <PlusIcon />
        </span>
        New voyage
      </Link>
    </>
  );

  const counts = list?.counts;
  const voyages = list?.voyages ?? [];
  const firstLoad = !list && loading;
  const waiting = firstLoad || toPlanning;

  let body;
  if (error && (!list || stale)) {
    body = (
      <ListError title="The voyages didn't load" onRetry={reload} details={error}>
        Check your connection and try again. Nothing about your voyages changed.
      </ListError>
    );
  } else if (waiting || !list) {
    body = <ListSkeleton rows={6} label="Loading voyages" />;
  } else if (!voyages.length && !stale) {
    body = q ? (
      <ListEmpty title={`No voyage on ${TABS.find((t) => t.value === tab)!.label} matches “${q}”`} onClear={() => go({ q: "" })}>
        The search looks at titles on this tab.
      </ListEmpty>
    ) : (
      <ListEmpty title={EMPTY[tab].title}>{EMPTY[tab].text}</ListEmpty>
    );
  } else {
    body = (
      <div aria-busy={stale || undefined} data-testid="voyage-list" data-stale={stale ? "true" : undefined} className={`transition-opacity motion-reduce:transition-none ${stale ? "pointer-events-none opacity-60" : ""}`}>
        <VoyageRows voyages={voyages} ranked={tab === "active" && !q} canReorder={list.can_reorder} onReorder={reorder} rowMenu={(v) => voyageRowMenu(v, (what) => setHands({ id: v.id, what }))} />
      </div>
    );
  }

  return (
    <Page testId="voyages-page">
      {hands && <VoyageHands voyageId={hands.id} what={hands.what} onClose={() => setHands(null)} onVoyage={() => refresh()} />}
      <PageHeader title="Voyages" lead={view === "first" ? undefined : LEAD} actions={actions} />
      {view === "first" ? (
        <FirstVoyage templates={templates} canStart />
      ) : view === "reading" ? (
        <ReadingEpics />
      ) : (
        <>
          <Capacity />
          {note && (
            <div className="mt-6" data-testid="epics-note">
              <Callout variant={note.tone} title={note.title}>
                <p className="text-fg-secondary">{note.text}</p>
              </Callout>
            </div>
          )}
          <section className="mt-10 min-w-0" aria-label="Voyages" aria-busy={loading || undefined}>
            <ListToolbar
              className="mb-3"
              search={{
                value: q,
                onChange: (v) => go({ q: v }, true),
                placeholder: "Search voyages by title",
                label: "Search voyages",
              }}
              status={{
                label: "Show voyages",
                value: tab,
                onChange: (v) => go({ tab: v as Tab }),
                options: TABS.map((t) => ({ value: t.value, label: t.label, count: counts ? counts[t.value] : undefined, tone: t.tone })),
              }}
              summary={
                tab === "active" && !q && list?.can_reorder && voyages.length > 1
                  ? "Order is priority: a higher voyage gets free slots first. Drag a row, or use the arrow keys on its number."
                  : undefined
              }
            />
            {body}
            {error && list && !stale && (
              <div className="mt-3">
                <Callout variant="error" title="The voyages didn't refresh" actions={<button type="button" onClick={reload} className={buttonClass("secondary", "sm")}>Try again</button>}>
                  <p className="text-fg-secondary">What you see may be a moment old.</p>
                </Callout>
              </div>
            )}
            {list && !stale && <LoadMore hasMore={!!data?.next} loading={more === "loading"} failed={more === "failed"} onClick={loadMore} />}
            <p className="sr-only" aria-live="polite" data-testid="reorder-say">
              {say}
            </p>
          </section>
          {tab === "active" && !q && !stale && list && list.done_recently.length > 0 && (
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
