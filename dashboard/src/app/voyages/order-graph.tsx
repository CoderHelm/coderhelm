"use client";

// The order between a voyage's items, drawn as a graph (screen 06): one
// column per step of the order ("Starts first", "Then 2"), a line for every
// rule, the longest chain in blue (it sets the end date), and an icon for
// where each item runs. In "edit" mode a person drags from one item to
// another to add a rule ("the second starts after the first"), or clicks one
// item and then another (the keyboard way), and clicks a line to remove it.
// In "view" mode (the voyage page) clicking an item opens it.
//
// Every rule is a `depends_on` entry on the item that waits; the page sends
// `add_rule` / `remove_rule` edits and the server refuses a loop.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { focusRing } from "@/components/ui";
import type { Item, Milestone } from "@/lib/voyages";
import { RunIcon, machineName, runPlace } from "./parts";

export type GroupBy = "order" | "milestone" | "where";

const CW = 158; // column width
const NW = 136; // node width
const NH = 72; // node height: the number, then up to three lines of title
const RH = 88; // row height
const HEAD = 30; // room for the column heads
const BAND = 28; // room for a group's label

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

interface Placed {
  item: Item;
  col: number;
  row: number;
  x: number;
  y: number;
}

interface Band {
  key: string;
  label: string;
  top: number;
}

/** Where each node sits: columns by order; rows so the longest chain is a straight line and children sit near their parents. */
function layout(items: Item[], groupBy: GroupBy, milestones: Milestone[], critical: Set<string>): { placed: Map<string, Placed>; bands: Band[]; cols: number; height: number } {
  const depth = orderDepths(items);
  const ids = new Set(items.map((i) => i.id));
  const cols = Math.max(1, ...[...depth.values()].map((d) => d + 1));
  const bandOf = (it: Item): { key: string; label: string; rank: number } => {
    if (groupBy === "milestone") {
      const m = milestones.find((x) => x.id === it.milestone_id);
      return { key: it.milestone_id, label: m ? `Milestone ${m.n}: ${m.title}` : "Milestone", rank: m?.n ?? 99 };
    }
    if (groupBy === "where") {
      const p = runPlace(it);
      const rank = p.kind === "cloud" ? 0 : p.kind === "machine" ? 1 : p.kind === "person" ? 2 : 3;
      const label = p.kind === "cloud" ? "CoderHelm cloud" : p.kind === "person" ? `${p.label} by hand` : p.label;
      return { key: `${p.kind}:${p.label}`, label, rank };
    }
    return { key: "all", label: "", rank: 0 };
  };
  const groups = new Map<string, { label: string; rank: number; items: Item[] }>();
  for (const it of items) {
    const b = bandOf(it);
    const g = groups.get(b.key) ?? { label: b.label, rank: b.rank, items: [] };
    g.items.push(it);
    groups.set(b.key, g);
  }
  const sorted = [...groups.entries()].sort((a, b) => a[1].rank - b[1].rank || a[1].label.localeCompare(b[1].label));
  const placed = new Map<string, Placed>();
  const bands: Band[] = [];
  let top = HEAD;
  const pos = (it: Item) => (it.n ? it.n.split(".").map(Number) : [0, it.order ?? 0]);
  for (const [key, g] of sorted) {
    const banded = groupBy !== "order";
    if (banded) {
      bands.push({ key, label: g.label, top });
      top += BAND;
    }
    const taken = new Map<number, Set<number>>(); // col -> rows used
    const rowOf = new Map<string, number>();
    for (let c = 0; c < cols; c++) {
      const inCol = g.items
        .filter((i) => (depth.get(i.id) ?? 0) === c)
        .sort((a, b) => {
          const ca = critical.has(a.id) ? 0 : 1;
          const cb = critical.has(b.id) ? 0 : 1;
          if (ca !== cb) return ca - cb;
          const [am, ap] = pos(a);
          const [bm, bp] = pos(b);
          return am - bm || ap - bp;
        });
      const used = taken.get(c) ?? new Set<number>();
      for (const it of inCol) {
        const parentRows = parentsOf(it, ids).map((p) => rowOf.get(p)).filter((r): r is number => r !== undefined);
        let want = critical.has(it.id) ? 0 : parentRows.length ? Math.round(parentRows.reduce((a, b) => a + b, 0) / parentRows.length) : 0;
        while (used.has(want)) want++;
        used.add(want);
        rowOf.set(it.id, want);
      }
      taken.set(c, used);
    }
    const rows = Math.max(1, ...[...rowOf.values()].map((r) => r + 1));
    for (const it of g.items) {
      const col = depth.get(it.id) ?? 0;
      const row = rowOf.get(it.id) ?? 0;
      placed.set(it.id, { item: it, col, row, x: 4 + col * CW, y: top + row * RH });
    }
    top += rows * RH + (banded ? 8 : 0);
  }
  return { placed, bands, cols, height: top };
}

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

const GROUPS: { value: GroupBy; label: string }[] = [
  { value: "order", label: "By order" },
  { value: "milestone", label: "By milestone" },
  { value: "where", label: "By where it runs" },
];

export function OrderGraph({
  items,
  milestones = [],
  mode = "edit",
  critical: criticalIn,
  groupBy: groupIn,
  onGroupBy,
  onAddRule,
  onRemoveRule,
  onOpenItem,
  labelOf = (i) => i.n,
  footer,
  busy = false,
}: {
  items: Item[];
  milestones?: Milestone[];
  /** `edit`: drag or click two items to add a rule, click a line to remove one. `view`: click an item to open it. */
  mode?: "edit" | "view";
  /** The longest chain's item ids; worked out from the rules when not given. */
  critical?: string[];
  groupBy?: GroupBy;
  onGroupBy?: (g: GroupBy) => void;
  /** `item` starts after `after`. */
  onAddRule?: (item: string, after: string) => void;
  onRemoveRule?: (item: string, after: string) => void;
  onOpenItem?: (id: string) => void;
  /** The number or key a node shows: "2.1" in the breakdown, "ACME-517" once made. */
  labelOf?: (i: Item) => string;
  /** Under the graph: the gate chips. */
  footer?: ReactNode;
  /** An edit is on its way: lines and items wait. */
  busy?: boolean;
}) {
  const [groupOwn, setGroupOwn] = useState<GroupBy>("order");
  const groupBy = groupIn ?? groupOwn;
  const setGroup = (g: GroupBy) => (onGroupBy ? onGroupBy(g) : setGroupOwn(g));
  const live = items.filter((i) => i.state !== "dropped");
  const critical = useMemo(() => new Set(criticalIn ?? longestChain(live)), [criticalIn, live]);
  const { placed, bands, cols, height } = useMemo(() => layout(live, groupBy, milestones, critical), [live, groupBy, milestones, critical]);
  const width = Math.max(cols * CW, CW);
  const ids = new Set(live.map((i) => i.id));

  // The item picked first, waiting for the one that starts after it.
  const [picked, setPicked] = useState<string | null>(null);
  // A drag in progress: from which item, and where the pointer is (in the drawing's own coordinates).
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; moved: boolean } | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [say, setSay] = useState("");

  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPicked(null);
        setSay("Cancelled.");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked]);

  const name = useCallback((id: string) => {
    const it = live.find((i) => i.id === id);
    return it ? labelOf(it) : id;
  }, [live, labelOf]);

  const connect = useCallback(
    (from: string, to: string) => {
      if (from === to) return;
      const target = live.find((i) => i.id === to);
      if (target?.depends_on?.some((d) => d.item === from)) {
        setSay(`${name(to)} already starts after ${name(from)}.`);
        return;
      }
      setSay(`${name(to)} starts after ${name(from)}.`);
      onAddRule?.(to, from);
    },
    [live, name, onAddRule],
  );

  const clickNode = (id: string) => {
    if (mode === "view") {
      onOpenItem?.(id);
      return;
    }
    if (!picked) {
      setPicked(id);
      setSay(`${name(id)} picked. Choose the item that starts after it, or press Escape.`);
      return;
    }
    if (picked === id) {
      setPicked(null);
      setSay("Cancelled.");
      return;
    }
    const from = picked;
    setPicked(null);
    connect(from, id);
  };

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current?.getBoundingClientRect();
    return r ? { x: e.clientX - r.left, y: e.clientY - r.top } : { x: 0, y: 0 };
  };

  const onPointerDown = (id: string) => (e: React.PointerEvent) => {
    if (mode !== "edit" || busy || e.button !== 0) return;
    const p = local(e);
    setDrag({ from: id, x: p.x, y: p.y, moved: false });
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const p = local(e);
      setDrag((d) => (d ? { ...d, x: p.x, y: p.y, moved: d.moved || Math.abs(p.x - d.x) + Math.abs(p.y - d.y) > 6 } : d));
    };
    const up = (e: PointerEvent) => {
      const d = drag;
      setDrag(null);
      if (!d?.moved) return; // a click: the button's own handler runs
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-node]");
      const to = el?.dataset.node;
      if (to && to !== d.from) connect(d.from, to);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [drag, connect]);

  const edges: { from: string; to: string; crit: boolean }[] = [];
  for (const it of live) {
    for (const p of parentsOf(it, ids)) edges.push({ from: p, to: it.id, crit: critical.has(p) && critical.has(it.id) && isChainStep(p, it.id) });
  }
  function isChainStep(a: string, b: string) {
    const chain = criticalIn ?? longestChain(live);
    const i = chain.indexOf(a);
    return i >= 0 && chain[i + 1] === b;
  }

  const legendPlaces = places(live);
  const dragFrom = drag?.moved ? placed.get(drag.from) : undefined;

  return (
    <div data-testid="order-graph" data-group={groupBy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-fg-muted" aria-label="Legend">
          <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-5 rounded-full bg-accent-solid" />Longest chain: sets the end date</li>
          <li className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-5 rounded-full bg-line-emphasis" />Starts after</li>
          {legendPlaces.map((p) => (
            <li key={`${p.kind}:${p.label}`} className="inline-flex items-center gap-1.5"><RunIcon kind={p.kind} />{p.label}</li>
          ))}
        </ul>
        <div role="group" aria-label="Group the graph" className="flex flex-wrap gap-2">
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

      <div className="mt-5 overflow-x-auto" data-testid="graph-scroll">
        <div ref={box} className="relative select-none" style={{ width, height }}>
          <svg className="absolute inset-0 overflow-visible" width={width} height={height} role="group" aria-label={mode === "edit" ? "Order rules. Click a line to remove it." : "Order rules"}>
            <defs>
              <marker id="og-ar" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--ch-line-emphasis)" /></marker>
              <marker id="og-ac" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--ch-accent-solid)" /></marker>
            </defs>
            {edges.map(({ from, to, crit }) => {
              const a = placed.get(from);
              const b = placed.get(to);
              if (!a || !b) return null;
              const sx = a.x + NW;
              const sy = a.y + NH / 2;
              const ex = b.x;
              const ey = b.y + NH / 2;
              const mx = (sx + ex) / 2;
              const d = `M${sx},${sy} C${mx},${sy} ${mx},${ey} ${ex - 4},${ey}`;
              const words = `${name(to)} starts after ${name(from)}`;
              return (
                <g key={`${from}>${to}`} data-testid="order-edge" data-from={from} data-to={to} className="group/edge">
                  <path d={d} fill="none" stroke={crit ? "var(--ch-accent-solid)" : "var(--ch-line-emphasis)"} strokeWidth={crit ? 1.75 : 1.25} markerEnd={`url(#${crit ? "og-ac" : "og-ar"})`} className={mode === "edit" ? "group-hover/edge:stroke-[var(--ch-bad-solid)]" : ""} />
                  {mode === "edit" && (
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      role="button"
                      tabIndex={busy ? -1 : 0}
                      aria-label={`Remove the rule: ${words}`}
                      className="cursor-pointer focus:outline-none focus-visible:stroke-[var(--ch-line-emphasis)]"
                      onClick={() => {
                        setSay(`Removed: ${words}.`);
                        onRemoveRule?.(to, from);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSay(`Removed: ${words}.`);
                          onRemoveRule?.(to, from);
                        }
                      }}
                    >
                      <title>{`${words}. Click to remove.`}</title>
                    </path>
                  )}
                </g>
              );
            })}
            {dragFrom && drag && (
              <path d={`M${dragFrom.x + NW},${dragFrom.y + NH / 2} L${drag.x},${drag.y}`} stroke="var(--ch-accent-solid)" strokeWidth={1.5} strokeDasharray="4 3" fill="none" data-testid="drag-line" />
            )}
          </svg>
          {Array.from({ length: cols }, (_, i) => (
            <span key={i} aria-hidden="true" className="absolute text-xs text-fg-muted" style={{ left: 4 + i * CW, top: 0 }}>
              {i === 0 ? "Starts first" : `Then ${i + 1}`}
            </span>
          ))}
          {bands.map((b) => (
            <span key={b.key} className="absolute left-1 text-xs font-medium text-fg-secondary" style={{ top: b.top + 4 }} data-testid="graph-band">
              {b.label}
            </span>
          ))}
          {[...placed.values()].map(({ item, x, y }) => {
            const p = runPlace(item);
            const crit = critical.has(item.id);
            const isPicked = picked === item.id;
            const where = p.kind === "cloud" ? "the cloud" : p.kind === "machine" ? p.label : p.kind === "person" ? `${p.label} by hand` : "ask";
            return (
              <button
                key={item.id}
                type="button"
                data-node={item.id}
                data-testid="order-node"
                data-critical={crit ? "true" : undefined}
                aria-pressed={mode === "edit" ? isPicked : undefined}
                aria-label={`${labelOf(item)} ${item.title}, runs on ${where}${crit ? ", on the longest chain" : ""}`}
                disabled={busy}
                onPointerDown={onPointerDown(item.id)}
                onClick={(e) => {
                  if (drag?.moved) {
                    e.preventDefault();
                    return;
                  }
                  clickNode(item.id);
                }}
                className={`absolute flex flex-col justify-center rounded-md border bg-raised px-2.5 text-left ${isPicked ? "border-accent-solid ring-2 ring-accent-line" : crit ? "border-accent-line" : "border-line-strong"} ${mode === "edit" ? "cursor-grab hover:border-line-emphasis" : "hover:border-line-emphasis"} ${focusRing}`}
                style={{ left: x, top: y, width: NW, height: NH }}
              >
                <span className="flex items-center justify-between text-xs text-fg-muted text-numeric">
                  <span>{labelOf(item)}</span>
                  <RunIcon kind={p.kind} />
                </span>
                <span className="line-clamp-3 text-xs font-medium text-fg" title={item.title}>{item.title}</span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="sr-only" aria-live="polite" data-testid="graph-say">{say}</p>
      {mode === "edit" && picked && (
        <p className="mt-3 text-xs text-fg-muted" data-testid="graph-picked">
          {name(picked)} picked. Choose the item that starts after it, or press Escape.
        </p>
      )}
      {footer && <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">{footer}</div>}
    </div>
  );
}

export { machineName };
