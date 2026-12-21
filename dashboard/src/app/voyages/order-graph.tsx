"use client";

// The order between a voyage's items, as waves (screen 06). Items with no
// order rule either way sit together in one grid: they can run in parallel
// whenever there's room. Items that wait, and the items they wait for, are
// laid out left to right by wave: wave 1 waits for nothing, wave 2 waits for
// something in wave 1, and so on. Each card says what it waits for, and a
// line joins it to that item; the longest chain is blue (it sets the end
// date). On a phone the waves stack and the words carry the order.
//
// Setting the order is direct: drag one card onto another (the second waits
// for the first), or pick from "Waits for" on a card; the cross on a
// "Waits for" chip removes that rule. CoderHelm's suggested rules (two items
// change the same file) sit above, each with Add and Dismiss.
//
// Every rule is a `depends_on` entry on the item that waits; the page sends
// `add_rule` / `remove_rule` edits and the server refuses a loop.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SectionHeading } from "@/components/page";
import { focusRing } from "@/components/ui";
import { isDone, live, milestoneRank, steps } from "@/lib/voyage-plan";
import type { EditOp, Item, Milestone, Voyage } from "@/lib/voyages";
import { RunIcon, andList, machineName, runPlace } from "./parts";
import { AfterButton, Suggestion } from "./plan";

export type GroupBy = "order" | "milestone" | "where";

/** The items in this voyage that `item` waits on (rules to items elsewhere are left out of the drawing). */
function parentsOf(item: Item, ids: Set<string>): string[] {
  return (item.depends_on ?? []).map((d) => d.item).filter((p) => ids.has(p));
}

/** Each item's step in the order: 0 for items that start first, else one more than its latest parent. */
export function orderDepths(items: Item[]): Map<string, number> {
  const ids = new Set(items.map((i) => i.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0; // a loop never reaches the page; don't spin if one does
    visiting.add(id);
    const it = byId.get(id);
    const ps = it ? parentsOf(it, ids) : [];
    const d = ps.length ? Math.max(...ps.map(visit)) + 1 : 0;
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };
  items.forEach((i) => visit(i.id));
  return depth;
}

/** The longest chain of rules, by items (bigger items weigh more on a tie): it sets the end date. */
export function longestChain(items: Item[]): string[] {
  const ids = new Set(items.map((i) => i.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const weight = (i: Item) => (i.size === "large" ? 3 : i.size === "medium" ? 2 : 1);
  const best = new Map<string, { n: number; w: number; prev?: string }>();
  const depth = orderDepths(items);
  const order = [...items].sort((a, b) => (depth.get(a.id) ?? 0) - (depth.get(b.id) ?? 0));
  for (const it of order) {
    let pick: { n: number; w: number; prev?: string } = { n: 1, w: weight(it) };
    for (const p of parentsOf(it, ids)) {
      const b = best.get(p);
      if (!b) continue;
      const cand = { n: b.n + 1, w: b.w + weight(it), prev: p };
      if (cand.n > pick.n || (cand.n === pick.n && cand.w > pick.w)) pick = cand;
    }
    best.set(it.id, pick);
  }
  let end: string | undefined;
  for (const [id, b] of best) {
    const e = end ? best.get(end)! : undefined;
    if (!e || b.n > e.n || (b.n === e.n && b.w > e.w)) end = id;
  }
  const chain: string[] = [];
  while (end && byId.has(end) && !chain.includes(end)) {
    chain.unshift(end);
    end = best.get(end)?.prev;
  }
  return chain;
}

/** Items still on the plan that aren't done: the ones the order is about. */
function openItems(items: Item[]): Item[] {
  return live(items).filter((i) => !isDone(i));
}

export interface Layout {
  /** Open items with no rule either way among open items, and none to another voyage: they run in parallel any time. */
  free: Item[];
  /** Open items that wait or are waited for, by wave (wave 1 waits for nothing open). */
  waves: Item[][];
  /** Done items, last. */
  done: Item[];
}

/** Where every item goes: the free grid, a wave, or done. */
export function orderLayout(items: Item[], msRank?: Map<string, number>): Layout {
  const open = openItems(items);
  const ids = new Set(open.map((i) => i.id));
  const waited = new Set(open.flatMap((i) => parentsOf(i, ids)));
  const outside = (i: Item) => (i.depends_on ?? []).some((d) => d.item.includes("/"));
  const chained = (i: Item) => parentsOf(i, ids).length > 0 || waited.has(i.id) || outside(i);
  const free: Item[] = [];
  const waves: Item[][] = [];
  for (const s of steps(open, msRank)) {
    const inWave = s.items.filter(chained);
    free.push(...s.items.filter((i) => !chained(i)));
    if (inWave.length) waves[s.n - 1] = inWave;
  }
  // Inside a wave, items sit near what they wait for, so the lines cross less.
  const row = new Map<string, number>();
  const ordered = waves.filter(Boolean).map((w) => {
    const at = (i: Item) => {
      const ps = parentsOf(i, ids).map((p) => row.get(p)).filter((r): r is number => r !== undefined);
      return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : Number.MAX_SAFE_INTEGER;
    };
    const sorted = w.map((i, k) => ({ i, k, at: at(i) })).sort((a, b) => a.at - b.at || a.k - b.k).map((x) => x.i);
    sorted.forEach((i, k) => row.set(i.id, k));
    return sorted;
  });
  return { free, waves: ordered, done: live(items).filter(isDone) };
}

const GROUPS: { value: GroupBy; label: string }[] = [
  { value: "order", label: "By order" },
  { value: "milestone", label: "By milestone" },
  { value: "where", label: "By where it runs" },
];

/** The legend's places: the cloud, each person's MacBook, each person by hand. */
function places(items: Item[]): { kind: "cloud" | "machine" | "person" | "ask"; label: string }[] {
  const out = new Map<string, { kind: "cloud" | "machine" | "person" | "ask"; label: string }>();
  for (const it of items) {
    const p = runPlace(it);
    const label = p.kind === "person" ? `${p.label.split(" ")[0]} by hand` : p.label;
    out.set(`${p.kind}:${label}`, { kind: p.kind, label });
  }
  const rank = { cloud: 0, machine: 1, person: 2, ask: 3 };
  return [...out.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || a.label.localeCompare(b.label));
}

/** The band an item falls in when the board is grouped. */
function bandOf(it: Item, groupBy: GroupBy, milestones: Milestone[]): { key: string; label: string; rank: number } {
  if (groupBy === "milestone") {
    const m = milestones.find((x) => x.id === it.milestone_id);
    return { key: it.milestone_id, label: m ? `Milestone ${m.n}: ${m.title}` : "Milestone", rank: m?.n ?? 99 };
  }
  if (groupBy === "where") {
    const p = runPlace(it);
    const rank = p.kind === "cloud" ? 0 : p.kind === "machine" ? 1 : p.kind === "person" ? 2 : 3;
    const label = p.kind === "cloud" ? "Cloud" : p.kind === "person" ? `${p.label} by hand` : p.label;
    return { key: `${p.kind}:${p.label}`, label, rank };
  }
  return { key: "all", label: "", rank: 0 };
}

/** "After 2.1 and 1.3", or "After wave 1" when more than three items hold it. */
function waveNote(n: number, wave: Item[], all: Item[], labelOf: (i: Item) => string): string {
  if (n === 1) return wave.length > 1 ? "Can start now, together" : "Can start now";
  const ids = new Set(openItems(all).map((i) => i.id));
  const byId = new Map(all.map((i) => [i.id, i]));
  const ps = [...new Set(wave.flatMap((i) => parentsOf(i, ids)))].map((id) => byId.get(id)).filter((x): x is Item => !!x);
  return ps.length && ps.length <= 3 ? `After ${andList(ps.map(labelOf))}` : `After wave ${n - 1}`;
}

/** The free grid and the waves both lay cards out this way: as many columns as fit, never wider than their wave. */
const CARD_GRID = "grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(13rem,100%),1fr))]";

export function OrderGraph({
  voyage: v,
  onEdit,
  onOpenItem,
  labelOf = (i) => i.n,
  groupBy: groupIn,
  onGroupBy,
  footer,
  busy = false,
}: {
  voyage: Voyage;
  /** Set when the caller may change the order: drag, the After… picker and the suggestion send edits through it. */
  onEdit?: (ops: EditOp[]) => Promise<boolean>;
  /** Clicking a card's title opens the item. */
  onOpenItem?: (id: string) => void;
  /** The number or key a card shows: "2.1" in the breakdown, "FWY-517" once made. */
  labelOf?: (i: Item) => string;
  groupBy?: GroupBy;
  onGroupBy?: (g: GroupBy) => void;
  /** Under the board: the gate chips. */
  footer?: ReactNode;
  /** An edit is on its way: drags wait. */
  busy?: boolean;
}) {
  const items = useMemo(() => v.items ?? [], [v.items]);
  const milestones = useMemo(() => v.milestones ?? [], [v.milestones]);
  const [groupOwn, setGroupOwn] = useState<GroupBy>("order");
  const groupBy = groupIn ?? groupOwn;
  const setGroup = (g: GroupBy) => (onGroupBy ? onGroupBy(g) : setGroupOwn(g));
  const rank = useMemo(() => milestoneRank(milestones), [milestones]);
  const open = useMemo(() => openItems(items), [items]);
  const all = useMemo(() => orderLayout(items, rank), [items, rank]);
  const critical = useMemo(() => {
    const chain = longestChain(open);
    return chain.length > 1 ? chain : [];
  }, [open]);
  const critSet = useMemo(() => new Set(critical), [critical]);
  const waveOf = useMemo(() => {
    const m = new Map<string, number>();
    all.waves.forEach((w, i) => w.forEach((it) => m.set(it.id, i + 1)));
    return m;
  }, [all]);
  const editable = !!onEdit;
  const parallel = v.settings?.parallel ?? v.shape?.parallel;
  const upTo = parallel ? `, up to ${parallel} at once` : "";
  const chainedCount = all.waves.reduce((n, w) => n + w.length, 0);

  const summary = !open.length
    ? "Every item is done."
    : !chainedCount
      ? `No order rules yet: ${open.length === 1 ? "the item can" : `all ${open.length} ${all.done.length ? "open " : ""}items can`} start now${open.length > 1 ? upTo : ""}.`
      : `${chainedCount} ${chainedCount === 1 ? "item runs" : "items run"} in ${all.waves.length} ${all.waves.length === 1 ? "wave" : "waves"}${all.free.length ? `; ${all.free.length} more ${all.free.length === 1 ? "has" : "have"} no rules and can start any time${upTo}` : ""}.`;

  // ── Drag one card onto another: the second waits for the first ──
  const [drag, setDrag] = useState<{ from: string; x0: number; y0: number; x: number; y: number; moved: boolean; over?: string } | null>(null);
  const [say, setSay] = useState("");
  const outer = useRef<HTMLDivElement | null>(null);
  const name = useCallback((id: string) => {
    const it = items.find((i) => i.id === id);
    return it ? labelOf(it) : id;
  }, [items, labelOf]);

  const connect = useCallback(
    (from: string, to: string) => {
      if (from === to || !onEdit) return;
      const target = items.find((i) => i.id === to);
      if (target?.depends_on?.some((d) => d.item === from)) {
        setSay(`${name(to)} already waits for ${name(from)}.`);
        return;
      }
      setSay(`${name(to)} waits for ${name(from)}.`);
      void onEdit([{ op: "add_rule", item: to, after: from }]);
    },
    [items, name, onEdit],
  );

  const local = (e: { clientX: number; clientY: number }) => {
    const r = outer.current?.getBoundingClientRect();
    return r ? { x: e.clientX - r.left, y: e.clientY - r.top } : { x: 0, y: 0 };
  };

  const onPointerDown = (id: string) => (e: React.PointerEvent) => {
    // Touch scrolls the page; a drag is for a mouse or a pen. Buttons inside the card keep their own clicks.
    if (!editable || busy || e.button !== 0 || e.pointerType === "touch") return;
    if ((e.target as HTMLElement).closest("[data-nodrag]")) return;
    const p = local(e);
    setDrag({ from: id, x0: p.x, y0: p.y, x: p.x, y: p.y, moved: false });
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const p = local(e);
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-node]")?.dataset.node;
      setDrag((d) => (d ? { ...d, x: p.x, y: p.y, over, moved: d.moved || Math.abs(p.x - d.x0) + Math.abs(p.y - d.y0) > 6 } : d));
    };
    const up = (e: PointerEvent) => {
      const d = drag;
      setDrag(null);
      if (!d?.moved) return; // a click: the card's own buttons handle it
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-node]")?.dataset.node;
      if (to && to !== d.from) connect(d.from, to);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [drag, connect]);

  // A click right after a drag is not a click on the title.
  const dragged = useRef(false);
  useEffect(() => {
    if (drag?.moved) dragged.current = true;
  }, [drag?.moved]);

  const dragFrom = drag?.moved ? drag : null;

  // ── The groups (one when ordered by order) ──
  const bands = useMemo(() => {
    const keyed = new Map<string, { label: string; rank: number; ids: Set<string> }>();
    for (const it of live(items)) {
      const b = bandOf(it, groupBy, milestones);
      const g = keyed.get(b.key) ?? { label: b.label, rank: b.rank, ids: new Set<string>() };
      g.ids.add(it.id);
      keyed.set(b.key, g);
    }
    return [...keyed.entries()]
      .sort((a, b) => a[1].rank - b[1].rank || a[1].label.localeCompare(b[1].label))
      .map(([key, g]) => {
        const pick = (xs: Item[]) => xs.filter((i) => g.ids.has(i.id));
        return {
          key,
          label: g.label,
          free: pick(all.free),
          waves: all.waves.map((w, i) => ({ n: i + 1, items: pick(w) })).filter((w) => w.items.length),
          done: pick(all.done),
        };
      });
  }, [items, groupBy, milestones, all]);

  const card = (it: Item) => {
    const p = runPlace(it);
    const done = isDone(it);
    const crit = critSet.has(it.id);
    const where = p.kind === "cloud" ? "the cloud" : p.kind === "machine" ? p.label : p.kind === "person" ? `${p.label} by hand` : "ask";
    const isFrom = dragFrom?.from === it.id;
    const isOver = !!dragFrom && dragFrom.over === it.id && !isFrom;
    const border = isOver ? "border-accent-solid ring-2 ring-accent-line" : isFrom ? "border-accent-solid" : crit ? "border-accent-line" : "border-line-strong";
    const title = (
      <span className={`line-clamp-2 text-sm font-medium ${done ? "text-fg-muted" : "text-fg"}`} title={it.title}>
        {it.title}
      </span>
    );
    return (
      <article
        key={it.id}
        data-node={it.id}
        data-testid="order-node"
        data-critical={crit ? "true" : undefined}
        data-wave={waveOf.get(it.id)}
        aria-label={`${labelOf(it)} ${it.title}, runs on ${where}${crit ? ", on the longest chain" : ""}${done ? ", done" : ""}`}
        onPointerDown={onPointerDown(it.id)}
        className={`relative flex min-w-0 flex-col gap-1 rounded-lg border bg-raised px-3 py-2.5 ${border} ${editable && !done ? "cursor-grab active:cursor-grabbing" : ""}`}
      >
        <span className="flex items-center justify-between gap-2 text-xs text-fg-muted">
          <span className="text-numeric">{labelOf(it)}</span>
          <span className="inline-flex items-center gap-1.5">
            {done && <span>Done</span>}
            <RunIcon kind={p.kind} />
          </span>
        </span>
        {onOpenItem ? (
          <button
            type="button"
            data-nodrag
            onClick={() => {
              if (dragged.current) {
                dragged.current = false;
                return;
              }
              onOpenItem(it.id);
            }}
            className={`rounded text-left hover:underline hover:decoration-line-strong hover:underline-offset-4 ${focusRing}`}
          >
            {title}
          </button>
        ) : (
          title
        )}
        {!done && (
          <span data-nodrag className="min-w-0">
            <AfterButton item={it} items={items} onEdit={onEdit} keyOf={labelOf} short />
          </span>
        )}
      </article>
    );
  };

  return (
    <div data-testid="order-graph" data-group={groupBy}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-80">
          <p className="text-sm text-fg" data-testid="order-summary">{summary}</p>
          {editable && open.length > 1 && (
            <p className="mt-0.5 text-xs text-fg-muted max-md:hidden">Drag one card onto another to make it wait for the first, or use After… on a card.</p>
          )}
        </div>
        <div role="group" aria-label="Group the items" className="flex flex-wrap gap-2">
          {GROUPS.map((g) => {
            const on = g.value === groupBy;
            return (
              <button
                key={g.value}
                type="button"
                aria-pressed={on}
                onClick={() => setGroup(g.value)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-sm max-md:min-h-11 ${on ? "border-transparent bg-inverse font-medium text-fg-inverse" : "border-line-strong text-fg-secondary hover:bg-control hover:text-fg"} ${focusRing}`}
              >
                {g.label}
              </button>
            );
          })}
        </div>
      </div>

      {editable && (
        <div className="mt-4 empty:hidden">
          <Suggestion v={v} onEdit={onEdit} />
        </div>
      )}

      <div ref={outer} className="relative mt-5 select-none space-y-8">
        {bands.map((b) => (
          <div key={b.key} className="space-y-6" data-testid="order-band">
            {groupBy !== "order" && (
              <h3 className="text-section-title text-fg" data-testid="graph-band">
                {b.label}
              </h3>
            )}
            {b.waves.length > 0 && (
              <Waves
                waves={b.waves}
                items={items}
                labelOf={labelOf}
                critical={critical}
                card={card}
              />
            )}
            {b.free.length > 0 && (
              <section aria-label="Can start any time" data-testid="order-free">
                <SectionHeading level={3} count={b.free.length}>
                  {chainedCount ? "Can start any time" : "Can start now"}
                </SectionHeading>
                <p className="mt-0.5 text-xs text-fg-muted">No order rules: these run in parallel whenever there’s room{upTo}.</p>
                <div className={`mt-3 ${CARD_GRID}`}>{b.free.map(card)}</div>
              </section>
            )}
            {b.done.length > 0 && (
              <section aria-label="Done" data-testid="order-done">
                <SectionHeading level={3} count={b.done.length}>Done</SectionHeading>
                <div className={`mt-3 ${CARD_GRID}`}>{b.done.map(card)}</div>
              </section>
            )}
          </div>
        ))}
        {dragFrom && (
          <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            <path d={`M${dragFrom.x0},${dragFrom.y0} L${dragFrom.x},${dragFrom.y}`} stroke="var(--ch-accent-solid)" strokeWidth={1.5} strokeDasharray="4 3" fill="none" data-testid="drag-line" />
          </svg>
        )}
      </div>

      {critical.length > 1 && (
        <p className="mt-5 inline-flex items-center gap-1.5 text-xs text-fg-muted max-md:hidden" data-testid="order-legend">
          <span aria-hidden="true" className="h-0.5 w-5 rounded-full bg-accent-solid" />
          The longest chain, in blue, sets the end date.
          {places(open).map((p) => (
            <span key={`${p.kind}:${p.label}`} className="ml-3 inline-flex items-center gap-1.5"><RunIcon kind={p.kind} />{p.label}</span>
          ))}
        </p>
      )}
      <p className="sr-only" aria-live="polite" data-testid="graph-say">{say}</p>
      {footer && <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">{footer}</div>}
    </div>
  );
}

/**
 * The waves, left to right from `md:` (stacked on a phone), with a line from
 * each item to the ones that wait for it. The lines are measured from the
 * cards, so they follow the cards however the columns wrap.
 */
function Waves({
  waves,
  items,
  labelOf,
  critical,
  card,
}: {
  waves: { n: number; items: Item[] }[];
  items: Item[];
  labelOf: (i: Item) => string;
  critical: string[];
  card: (i: Item) => ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const [rects, setRects] = useState<Record<string, { l: number; r: number; t: number; b: number }>>({});
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const o = el.getBoundingClientRect();
    const next: Record<string, { l: number; r: number; t: number; b: number }> = {};
    el.querySelectorAll<HTMLElement>("[data-node]").forEach((n) => {
      const r = n.getBoundingClientRect();
      next[n.dataset.node!] = { l: r.left - o.left + el.scrollLeft, r: r.right - o.left + el.scrollLeft, t: r.top - o.top, b: r.bottom - o.top };
    });
    setRects((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    setSize((s) => (s.w === el.scrollWidth && s.h === el.scrollHeight ? s : { w: el.scrollWidth, h: el.scrollHeight }));
    setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  useLayoutEffect(measure, [measure, waves]);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const here = new Set(waves.flatMap((w) => w.items.map((i) => i.id)));
  const ids = new Set(openItems(items).map((i) => i.id));
  const waveNo = new Map(waves.flatMap((w) => w.items.map((i) => [i.id, w.n] as const)));
  const edges: { from: string; to: string; crit: boolean; skip: boolean }[] = [];
  for (const w of waves) {
    for (const it of w.items) {
      for (const p of parentsOf(it, ids)) {
        if (!here.has(p)) continue;
        const i = critical.indexOf(p);
        edges.push({ from: p, to: it.id, crit: i >= 0 && critical[i + 1] === it.id, skip: (waveNo.get(it.id) ?? 0) - (waveNo.get(p) ?? 0) > 1 });
      }
    }
  }
  const near = (e: { from: string; to: string }) => !hover || e.from === hover || e.to === hover;
  // A rule that skips a wave would run behind the cards between; it shows when either end is pointed at, and the card's After line says it always.
  const shown = (e: { from: string; to: string; skip: boolean }) => !e.skip || (!!hover && (e.from === hover || e.to === hover));

  const many = waves.length > 5;
  return (
    <div className="relative">
    <div
      ref={box}
      className="relative overflow-x-auto md:pb-1"
      data-testid="order-waves"
      onScroll={measure}
      onPointerOver={(e) => setHover((e.target as HTMLElement).closest<HTMLElement>("[data-node]")?.dataset.node ?? null)}
      onPointerLeave={() => setHover(null)}
    >
      <svg aria-hidden="true" className="pointer-events-none absolute left-0 top-0 overflow-visible max-md:hidden" width={size.w} height={size.h}>
        <defs>
          <marker id="og-ar" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--ch-line-emphasis)" /></marker>
          <marker id="og-ac" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--ch-accent-solid)" /></marker>
        </defs>
        {edges.map((e) => {
          const a = rects[e.from];
          const b = rects[e.to];
          if (!a || !b) return null;
          const sx = a.r;
          const sy = (a.t + a.b) / 2;
          const ex = b.l;
          const ey = (b.t + b.b) / 2;
          const mx = (sx + ex) / 2;
          return (
            <path
              key={`${e.from}>${e.to}`}
              data-testid="order-edge"
              data-from={e.from}
              data-to={e.to}
              d={`M${sx},${sy} C${mx},${sy} ${mx},${ey} ${ex - 3},${ey}`}
              fill="none"
              stroke={e.crit ? "var(--ch-accent-solid)" : "var(--ch-line-emphasis)"}
              strokeWidth={e.crit ? 1.75 : 1.25}
              markerEnd={`url(#${e.crit ? "og-ac" : "og-ar"})`}
              opacity={!shown(e) ? 0 : near(e) ? 1 : 0.25}
            />
          );
        })}
      </svg>
      <ol className={`relative grid gap-6 md:grid-flow-col ${many ? "md:[grid-auto-columns:minmax(11rem,1fr)] md:gap-x-8" : "md:[grid-auto-columns:minmax(12rem,1fr)] md:gap-x-10"}`}>
        {waves.map((w) => (
          <li key={w.n} className="min-w-0" data-testid="order-wave" data-wave={w.n}>
            <p className="text-sm font-medium text-fg">Wave {w.n}</p>
            <p className="text-xs text-fg-muted" data-testid="wave-note">{waveNote(w.n, w.items, items, labelOf)}</p>
            <div className={`mt-3 ${CARD_GRID}`}>{w.items.map(card)}</div>
          </li>
        ))}
      </ol>
    </div>
      {more && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-surface to-transparent max-md:hidden" data-testid="waves-more" />}
    </div>
  );
}

export { machineName };
