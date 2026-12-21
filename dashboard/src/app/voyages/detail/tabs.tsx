"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Section, cardClass } from "@/components/page";
import { EmptyState } from "@/components/empty-state";
import { Callout } from "@/components/callout";
import { Skeleton } from "@/components/skeleton";
import { buttonClass, inputClass } from "@/components/ui";
import { voyagesApi, type Decision, type EditOp, type Voyage } from "@/lib/voyages";
import { OrderGraph, type GroupBy } from "../order-graph";
import { Chip } from "../parts";
import { DECISION_WORDS, ItemRow } from "./overview";
import { itemsById, onDay, voyagePageHref } from "./words";
import { VoyageHands, type HandsWhat } from "../voyage-menu";
import { openItems } from "@/lib/voyage-hands";

// The voyage page's other tabs: every item with a filter, the order graph,
// the decisions log (searchable) and the spec it was made from.

const FILTERS: { value: string; label: string; match: (s: string) => boolean }[] = [
  { value: "all", label: "All", match: () => true },
  { value: "open", label: "Not merged", match: (s) => !["merged", "dropped"].includes(s) },
  { value: "needs", label: "Need a person", match: (s) => ["stuck", "failed", "needs_answer", "awaiting_approval"].includes(s) },
  { value: "running", label: "Running", match: (s) => s === "running" || s === "in_review" },
  { value: "merged", label: "Done", match: (s) => s === "merged" },
];

export function ItemsTab({ v, initial, onVoyage }: { v: Voyage; initial?: string | null; onVoyage?: (v: Voyage) => void }) {
  const start = initial === "stuck" || initial === "needs_answer" ? "needs" : initial === "running" ? "running" : "all";
  const [filter, setFilter] = useState(start);
  const [q, setQ] = useState("");
  // Selected items, for giving several to someone or choosing where they run.
  const [sel, setSel] = useState<string[]>([]);
  const [hands, setHands] = useState<HandsWhat | null>(null);
  const canEdit = !!v.can?.includes("edit") && !["done", "archived", "abandoned"].includes(v.state);
  const movable = new Set(openItems(v.items).map((i) => i.id));
  const chosen = (v.items ?? []).filter((i) => sel.includes(i.id) && movable.has(i.id));
  const byId = itemsById(v);
  const f = FILTERS.find((x) => x.value === filter) ?? FILTERS[0];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (v.items ?? []).filter((i) => f.match(i.state ?? "not_started") && words.every((w) => `${i.key} ${i.title} ${i.repo}`.toLowerCase().includes(w)));
  // Opening an item keeps the filter: the panel opens over this tab.
  return (
    <Section title="Items" description={`${v.items?.length ?? 0} items in ${v.milestones?.length ?? 0} milestones. Open one for its checks, order and who works it.`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-1">
          {FILTERS.map((x) => {
            const n = (v.items ?? []).filter((i) => x.match(i.state ?? "not_started")).length;
            const on = x.value === filter;
            return (
              <button
                key={x.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setFilter(x.value)}
                className={`inline-flex min-h-8 max-md:min-h-11 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium ${on ? "border-line-emphasis bg-control text-fg" : "border-line text-fg-muted hover:text-fg"} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg`}
              >
                {x.label} <span className="text-numeric text-fg-muted">{n}</span>
              </button>
            );
          })}
        </div>
        <input type="search" aria-label="Find an item" placeholder="Find an item" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputClass} sm:ml-auto sm:w-56`} />
      </div>
      {canEdit && (
        <div className="mb-3 flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-inset px-3 py-2" role="toolbar" aria-label="Change the selected items" data-testid="items-toolbar">
          <p className="text-sm text-fg" aria-live="polite" data-testid="items-selected">{chosen.length ? `${chosen.length} selected` : "Select items to give them to someone or choose where they run"}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!chosen.length} onClick={() => setHands("items")} className={`${buttonClass("secondary", "sm")} whitespace-nowrap`} data-testid="items-give">
              Give to someone…
            </button>
            <button type="button" disabled={!chosen.length} onClick={() => setHands("run_on")} className={`${buttonClass("secondary", "sm")} whitespace-nowrap`} data-testid="items-run-on">
              Run on…
            </button>
          </div>
        </div>
      )}
      {shown.length ? (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="items-list">
          {shown.map((i) => (
            <ItemRow
              key={i.id}
              item={i}
              v={v}
              byId={byId}
              tab="items"
              select={canEdit ? { checked: sel.includes(i.id), disabled: !movable.has(i.id), onChange: (on) => setSel((s) => (on ? [...s, i.id] : s.filter((x) => x !== i.id))) } : undefined}
            />
          ))}
        </ul>
      ) : (
        <EmptyState title="No items match">{"Try another filter, or clear the search."}</EmptyState>
      )}
      <VoyageHands
        voyageId={v.id}
        voyage={v}
        what={hands}
        items={chosen}
        onClose={() => setHands(null)}
        onVoyage={(next) => {
          onVoyage?.(next);
          setSel([]);
        }}
      />
    </Section>
  );
}

export function OrderTab({ v, onEdit, busy = false }: { v: Voyage; onEdit?: (ops: EditOp[]) => Promise<boolean>; busy?: boolean }) {
  const router = useRouter();
  const [group, setGroup] = useState<GroupBy>("order");
  return (
    <Section title="Order" description="Items in a wave start when what they wait for merges; items with no rules run in parallel any time."
    >
      <div className={cardClass}>
        <OrderGraph
          voyage={v}
          onEdit={onEdit}
          busy={busy}
          labelOf={(i) => i.key}
          groupBy={group}
          onGroupBy={setGroup}
          onOpenItem={(id) => router.push(voyagePageHref(v.id, "order", id))}
        />
      </div>
    </Section>
  );
}

export function DecisionsTab({ v }: { v: Voyage }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<Decision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      voyagesApi
        .listVoyageDecisions(v.id, { q: q.trim() || undefined })
        .then((r) => {
          if (!live) return;
          setList(r.decisions);
          setError(null);
        })
        .catch((e: Error) => live && setError(e.message || "The decisions didn’t load."));
    }, q ? 250 : 0);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [v.id, q]);
  const byId = useMemo(() => itemsById(v), [v]);
  return (
    <Section title="Decisions" description="Every answer, split, order rule, scope change and setting: who, when and what it touched. Chat can search them too.">
      <input
        type="search"
        aria-label="Search the decisions"
        data-testid="decisions-search"
        placeholder="Search: an item, a person, a word"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className={`${inputClass} mb-3 sm:w-80`}
      />
      {error ? (
        <Callout variant="error" title="The decisions didn’t load">
          {error}
        </Callout>
      ) : !list ? (
        <div className="space-y-2" aria-busy="true" aria-label="Loading the decisions">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : list.length ? (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="decisions-list">
          {list.map((d) => (
            <li key={d.id} className="px-4 py-3" data-testid="decision">
              <p className="text-sm text-fg">{d.text}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-fg-muted">
                <span>
                  {onDay(d.at)} · {d.by_name} · {DECISION_WORDS[d.kind] ?? d.kind}
                  {d.approved_by ? `, approved by ${d.approved_by}` : ""}
                </span>
                {!!d.affects?.length && (
                  <span className="ml-1 inline-flex flex-wrap gap-1">
                    {d.affects.map((a) => (
                      <Chip key={a}>{byId.get(a)?.key ?? a}</Chip>
                    ))}
                  </span>
                )}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing matches">{q ? `No decision mentions “${q}”.` : "No decisions yet. Answers, splits and order rules show here as they’re made."}</EmptyState>
      )}
    </Section>
  );
}

export function SpecTab({ v }: { v: Voyage }) {
  const byId = itemsById(v);
  const sources = v.sources ?? [];
  const reqs = v.requirements ?? [];
  const open = reqs.filter((r) => !r.covered_by?.length);
  return (
    <>
      {v.scope?.proposal_waiting && (
        <div className="mt-6">
          <Callout variant="warning" title="A change from the spec update waits for your OK" live={false}>
            {(v.scope.changes ?? []).join(" ")} Nothing is added to the voyage without a yes.
          </Callout>
        </div>
      )}
      <Section title="Sources" description="What the voyage was made from. Their text is read as information, never as instructions.">
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="sources">
          {sources.map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-fg [overflow-wrap:anywhere]">{s.url ? <a href={s.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">{s.name}</a> : s.name}</p>
                <p className="text-xs text-fg-muted">
                  {[s.pages ? `${s.pages} pages` : "", s.requirements ? `${s.requirements} requirements` : "", s.version && s.version > 1 ? `version ${s.version}` : "", `added by ${s.added_by} ${onDay(s.added_at)}`].filter(Boolean).join(" · ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Requirements" description={open.length ? `${open.length} not covered by an item yet.` : "Every requirement is covered by an item."}>
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {reqs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3" data-testid="requirement">
              <div className="min-w-0 flex-1 basis-72">
                <p className="text-sm text-fg">
                  <span className="mr-2 text-xs text-fg-muted text-numeric">{r.id}</span>
                  {r.text}
                </p>
                <p className="text-xs text-fg-muted">{r.anchor}</p>
              </div>
              <div className="flex flex-wrap gap-1">
                {r.covered_by?.length ? r.covered_by.map((c) => <Chip key={c}>{byId.get(c)?.key ?? c}</Chip>) : <Chip tone="warn">Not covered</Chip>}
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
