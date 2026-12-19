"use client";

// The outline (screen 05): milestones and their items, each with its
// readiness, repo, size, who has it, where it runs and what it waits on
// (each a button on the row). Pick items with their boxes and Split, Merge,
// Move, Assign, Run on or Ask; drag an item (or its handle
// with the arrow keys) to reorder; open one to see what done means and the
// files it changes; add an item or a milestone at the end.

import { useMemo, useRef, useState } from "react";
import { WarningIcon } from "@/components/icons";
import { FilePath } from "@/components/file-path";
import { cardClass } from "@/components/page";
import { Select } from "@/components/select";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import type { EditOp, Item, Milestone, Voyage } from "@/lib/voyages";
import { Chip, ChevronIcon, GateIcon, GripIcon, ItemStatePill, PersonIcon, PlusIcon, ReadinessDot, RunPlaceChip, SIZE_LABEL, SparkleIcon, SplitIcon, andList } from "../parts";
import { LaptopIcon, MergeIcon } from "@/components/icons";
import { EditDialog, type Action } from "./dialogs";
import { AssignPanel } from "../assign";
import { AfterButton, PersonButton, WhereButton } from "../plan";
import { VoyageHands } from "../voyage-menu";
import { doneHow, isDone } from "@/lib/voyage-plan";
import { joinParts } from "@/lib/voyage-page";

const END: Record<string, string> = { e2e_preview: "e2e on the preview", requests_staging: "requests suite on staging", person: "a person checks it" };

function endText(m: Milestone): string | null {
  const c = m.end_check;
  if (!c || c.kind === "none") return null;
  return c.detail || END[c.kind] || null;
}

function ItemRow({
  it,
  allItems,
  onEdit,
  onRunOn,
  selected,
  open,
  onSelect,
  onOpen,
  onKeyMove,
  dragProps,
  over,
}: {
  it: Item;
  allItems: Item[];
  onEdit?: (ops: EditOp[]) => Promise<boolean>;
  onRunOn?: (it: Item) => void;
  selected: boolean;
  open: boolean;
  onSelect: (on: boolean) => void;
  onOpen: () => void;
  onKeyMove: (dir: -1 | 1) => void;
  dragProps: React.LiHTMLAttributes<HTMLLIElement>;
  over: boolean;
}) {
  const sources = [...new Set((it.done_when ?? []).map((c) => c.source).filter(Boolean))] as string[];
  const done = isDone(it);
  const how = doneHow(it);
  const checks = it.done_when ?? [];
  const touches = it.touches ?? [];
  const areas = it.areas ?? [];
  // Only what the item has: an empty part is left out, never shown as "none yet".
  const hasDetail = !done && (checks.length > 0 || touches.length > 0 || areas.length > 0 || !!it.touches_note || !!it.not_in_item);
  const detailId = `detail-${it.id}`;
  return (
    <li
      {...dragProps}
      data-testid="outline-item"
      data-item={it.id}
      data-n={it.n}
      className={`group flex items-start gap-2 rounded-md border px-2 py-2.5 ${selected ? "border-accent-line bg-accent-soft" : "border-transparent hover:bg-hover"} ${over ? "shadow-[inset_0_2px_0_var(--ch-accent-solid)]" : ""}`}
    >
      <button
        type="button"
        data-testid="item-grip"
        aria-label={`Move ${it.n}. Arrow up or down.`}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            onKeyMove(e.key === "ArrowUp" ? -1 : 1);
          }
        }}
        className={`-my-0.5 -ml-1 flex h-6 w-6 shrink-0 cursor-grab items-center justify-center rounded text-fg-subtle opacity-60 group-hover:opacity-100 focus-visible:opacity-100 max-md:hidden ${focusRing}`}
      >
        <GripIcon />
      </button>
      <input
        type="checkbox"
        checked={selected}
        onChange={(e) => onSelect(e.target.checked)}
        aria-label={`Select ${it.n} ${it.title}`}
        className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`}
        data-testid="item-check"
      />
      <span className="mt-0.5 w-8 shrink-0 text-xs text-fg-muted text-numeric">{it.n}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <button type="button" onClick={onOpen} aria-expanded={open} aria-controls={detailId} className={`flex min-w-0 items-start rounded text-left text-sm font-medium text-fg hover:underline underline-offset-4 ${focusRing}`} data-testid="item-title">
            <span className="[overflow-wrap:anywhere]">{it.title}</span>
          </button>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-fg-muted" data-testid="item-facts">
            {/* Done is done, however it got done: the pill says Done; how is in small words. */}
            {done || it.state === "dropped" ? <ItemStatePill state={it.state ?? "merged"} /> : <ReadinessDot readiness={it.readiness} />}
            {joinParts([done ? (how === "Done" ? "" : how) : it.repo, done ? "" : it.size ? SIZE_LABEL[it.size] : ""])
              .split(" · ")
              .filter(Boolean)
              .map((part) => (
                <span key={part} className="inline-flex items-center gap-2">
                  <span aria-hidden="true">·</span>
                  <span>{part}</span>
                </span>
              ))}
          </div>
        </div>
        {!done && it.state !== "dropped" && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <PersonButton item={it} onEdit={onEdit} />
          <WhereButton item={it} onOpen={onRunOn ? () => onRunOn(it) : undefined} />
          <AfterButton item={it} items={allItems} onEdit={onEdit} keyOf={(x) => x.n} />
          {it.size_note && (
            <span className="inline-flex items-center gap-1 text-xs text-warn">
              <span aria-hidden="true" className="inline-flex h-3 w-3 [&_svg]:h-full [&_svg]:w-full"><WarningIcon /></span>
              {it.size_note}
            </span>
          )}
          {(it.open_questions ?? []).length > 0 && <span className="text-xs text-warn">Waits on an answer</span>}
        </div>
        )}
        {open && hasDetail && (
          <div id={detailId} className="mt-3 grid gap-4 rounded-md border border-line bg-inset p-3 sm:grid-cols-2" data-testid="item-detail">
            {checks.length > 0 && (
              <div className="min-w-0">
                <p className="text-xs font-medium text-fg-muted">Done when</p>
                <ul className="mt-1.5 space-y-1 text-sm text-fg">
                  {checks.map((c) => (
                    <li key={c.text} className="flex gap-2">
                      <span aria-hidden="true" className="mt-1 text-fg-muted">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                      </span>
                      {c.text}
                    </li>
                  ))}
                </ul>
                {sources.length > 0 && <p className="mt-2 text-xs text-fg-muted">From <span className="text-fg-secondary">{andList(sources)}</span></p>}
              </div>
            )}
            {(touches.length > 0 || areas.length > 0 || !!it.touches_note || !!it.not_in_item) && (
              <div className="min-w-0">
                {(touches.length > 0 || areas.length > 0) && (
                  <>
                    <p className="text-xs font-medium text-fg-muted">Changes</p>
                    {touches.length ? (
                      <ul className="mt-1.5 space-y-1">
                        {touches.map((f) => (
                          <li key={f}><FilePath path={f} className="text-fg-secondary" /></li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1.5 text-sm text-fg-secondary">{areas.join(", ")}</p>
                    )}
                  </>
                )}
                {it.touches_note && <p className="mt-2 text-xs text-fg-muted">{it.touches_note}</p>}
                {it.not_in_item && (
                  <>
                    <p className="mt-3 text-xs font-medium text-fg-muted">Not in this item</p>
                    <p className="mt-1 text-xs text-fg-secondary">{it.not_in_item}</p>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export function Outline({ voyage, busy, onEdit, onVoyage }: { voyage: Voyage; busy: boolean; onEdit: (ops: EditOp[]) => Promise<boolean>; onVoyage?: (v: Voyage) => void }) {
  const milestones = useMemo(() => [...(voyage.milestones ?? [])].sort((a, b) => a.n - b.n), [voyage.milestones]);
  const items = useMemo(() => (voyage.items ?? []).filter((i) => i.state !== "dropped"), [voyage.items]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const inMs = (m: string) => items.filter((i) => i.milestone_id === m).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [action, setAction] = useState<Action | null>(null);
  const [giving, setGiving] = useState<Item[] | null>(null);
  const [runOn, setRunOn] = useState<Item | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [adding, setAdding] = useState<"item" | "milestone" | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newMs, setNewMs] = useState(milestones[milestones.length - 1]?.id ?? "");
  const listRef = useRef<HTMLDivElement | null>(null);

  const selected = sel.map((id) => byId.get(id)).filter((x): x is Item => !!x);
  const people = [...new Set([voyage.owner_name, ...items.map((i) => i.assignee).filter((a): a is string => !!a)])];

  const moveTo = (id: string, milestone: string, position: number) => {
    void onEdit([{ op: "move", items: [id], milestone, position }]).then(() =>
      requestAnimationFrame(() => listRef.current?.querySelector<HTMLButtonElement>(`[data-item="${id}"] [data-testid="item-grip"]`)?.focus()),
    );
  };
  const keyMove = (it: Item, dir: -1 | 1) => {
    const list = inMs(it.milestone_id);
    const at = list.findIndex((x) => x.id === it.id);
    const to = at + dir;
    if (to >= 0 && to < list.length) return moveTo(it.id, it.milestone_id, to + 1);
    const mi = milestones.findIndex((m) => m.id === it.milestone_id) + dir;
    const m = milestones[mi];
    if (!m) return;
    moveTo(it.id, m.id, dir < 0 ? inMs(m.id).length + 1 : 1);
  };

  const addItem = async () => {
    const t = newTitle.trim();
    if (!t || !newMs) return;
    if (await onEdit([{ op: "add_item", milestone: newMs, title: t }])) {
      setNewTitle("");
      setAdding(null);
    }
  };
  const addMilestone = async () => {
    const t = newTitle.trim();
    if (!t) return;
    if (await onEdit([{ op: "add_milestone", title: t }])) {
      setNewTitle("");
      setAdding(null);
    }
  };

  const n = selected.length;
  const toolbarBtn = (a: Action, label: string, icon?: React.ReactNode, enabled = n > 0) => (
    <button type="button" disabled={!enabled || busy} onClick={() => setAction(a)} className={`${buttonClass("secondary", "sm")} whitespace-nowrap`} data-testid={`act-${a}`}>
      {icon && <span className="-ml-0.5 mr-1.5 inline-flex h-3.5 w-3.5 [&_svg]:h-full [&_svg]:w-full">{icon}</span>}
      {label}
    </button>
  );

  return (
    <div className={`${cardClass} p-2 sm:p-3`} ref={listRef} data-testid="outline">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-inset px-3 py-2" role="toolbar" aria-label="Change the selected items">
        <p className="text-sm text-fg" aria-live="polite" data-testid="selected-count">{n ? `${n} selected` : "Select items to change them"}</p>
        <div className="flex flex-wrap gap-2">
          {toolbarBtn("split", "Split", <SplitIcon />, n === 1)}
          {toolbarBtn("merge", "Merge with…", <MergeIcon />)}
          {toolbarBtn("move", "Move")}
          <button type="button" disabled={n === 0 || busy} onClick={() => setGiving(selected)} className={`${buttonClass("secondary", "sm")} whitespace-nowrap`} data-testid="act-assign">
            <span className="-ml-0.5 mr-1.5 inline-flex h-3.5 w-3.5 [&_svg]:h-full [&_svg]:w-full"><PersonIcon /></span>
            Assign…
          </button>
          {toolbarBtn("run_on", "Run on…", <LaptopIcon />)}
          {toolbarBtn("ask", "Ask CoderHelm to change it", <SparkleIcon />, true)}
        </div>
      </div>
      <ol className="mt-2 space-y-2">
        {milestones.map((m) => {
          const list = inMs(m.id);
          const isClosed = closed.has(m.id);
          const end = endText(m);
          return (
            <li
              key={m.id}
              className="min-w-0"
              data-testid="outline-milestone"
              onDragOver={(e) => {
                if (drag && !list.length) e.preventDefault();
              }}
              onDrop={(e) => {
                if (!drag || list.length) return;
                e.preventDefault();
                moveTo(drag, m.id, 1);
                setDrag(null);
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2">
                <button
                  type="button"
                  aria-expanded={!isClosed}
                  onClick={() => setClosed((c) => {
                    const next = new Set(c);
                    if (next.has(m.id)) next.delete(m.id);
                    else next.add(m.id);
                    return next;
                  })}
                  className={`flex min-w-0 items-center gap-2 rounded text-left ${focusRing}`}
                >
                  <span className="text-fg-muted"><ChevronIcon className={`transition-transform motion-reduce:transition-none ${isClosed ? "" : "rotate-90"}`} /></span>
                  <h3 className="text-section-title text-fg">Milestone {m.n}: {m.title}</h3>
                  <span className="text-xs text-fg-muted text-numeric">{list.length} {list.length === 1 ? "item" : "items"}</span>
                </button>
                <span className="flex flex-wrap items-center gap-3">
                  {end && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-fg-muted">
                      <GateIcon />
                      Ends with: {end}
                    </span>
                  )}
                  {list.length > 0 && (
                    <button type="button" disabled={busy} onClick={() => setGiving(list)} className={`rounded text-xs text-accent hover:text-accent-strong ${focusRing}`} data-testid="assign-milestone">
                      Give the milestone to someone
                    </button>
                  )}
                </span>
              </div>
              {!isClosed && (
                <ul className="space-y-0.5 sm:pl-5">
                  {list.map((it, k) => (
                    <ItemRow
                      key={it.id}
                      it={it}
                      allItems={items}
                      onEdit={busy ? undefined : onEdit}
                      onRunOn={(x) => setRunOn(x)}
                      selected={sel.includes(it.id)}
                      open={open === it.id}
                      onSelect={(on) => setSel((s) => (on ? [...s, it.id] : s.filter((x) => x !== it.id)))}
                      onOpen={() => setOpen((o) => (o === it.id ? null : it.id))}
                      onKeyMove={(d) => keyMove(it, d)}
                      over={over === it.id && drag !== it.id}
                      dragProps={{
                        draggable: !busy,
                        onDragStart: (e) => {
                          setDrag(it.id);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", it.id);
                        },
                        onDragOver: (e) => {
                          if (!drag) return;
                          e.preventDefault();
                          e.stopPropagation();
                          if (over !== it.id) setOver(it.id);
                        },
                        onDrop: (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const from = drag;
                          setDrag(null);
                          setOver(null);
                          if (from && from !== it.id) moveTo(from, m.id, k + 1);
                        },
                        onDragEnd: () => {
                          setDrag(null);
                          setOver(null);
                        },
                      }}
                    />
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      {adding ? (
        <form
          className="mt-2 flex flex-wrap items-center gap-2 px-2 pb-1"
          onSubmit={(e) => {
            e.preventDefault();
            void (adding === "item" ? addItem() : addMilestone());
          }}
          data-testid={`add-${adding}-form`}
        >
          <input
            autoFocus
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setAdding(null)}
            aria-label={adding === "item" ? "The new item, as an outcome" : "The new milestone"}
            placeholder={adding === "item" ? "Show saved addresses on the receipt" : "Milestone title"}
            className={`${inputClass} min-w-0 flex-1 basis-60`}
          />
          {adding === "item" && (
            <Select aria-label="In milestone" value={newMs} onChange={(v) => setNewMs(v)} options={milestones.map((m) => ({ value: m.id, label: `Milestone ${m.n}` }))} className="w-40" />
          )}
          <button type="submit" disabled={busy || !newTitle.trim()} className={buttonClass("primary", "sm")}>Add</button>
          <button type="button" onClick={() => setAdding(null)} className={buttonClass("ghost", "sm")}>Cancel</button>
        </form>
      ) : (
        <div className="mt-2 flex gap-2 px-2 pb-1">
          <button type="button" onClick={() => { setNewMs(milestones[milestones.length - 1]?.id ?? ""); setAdding("item"); }} className={`${buttonClass("ghost", "sm")} whitespace-nowrap`} data-testid="add-item">
            <span className="-ml-0.5 mr-1.5 inline-flex"><PlusIcon /></span>
            Add an item
          </button>
          <button type="button" onClick={() => setAdding("milestone")} className={`${buttonClass("ghost", "sm")} whitespace-nowrap`} data-testid="add-milestone">
            <span className="-ml-0.5 mr-1.5 inline-flex"><PlusIcon /></span>
            Add a milestone
          </button>
        </div>
      )}
      <VoyageHands voyageId={voyage.id} voyage={voyage} what={runOn ? "run_on" : null} items={runOn ? [runOn] : undefined} onClose={() => setRunOn(null)} onVoyage={onVoyage} />
      <AssignPanel
        open={!!giving}
        onOpenChange={(o) => !o && setGiving(null)}
        items={giving ?? []}
        onEdit={async (ops) => {
          const ok = await onEdit(ops);
          if (ok) setSel([]);
          return ok;
        }}
      />
      <EditDialog
        action={action}
        selected={selected}
        items={items}
        milestones={milestones}
        people={people}
        onClose={() => setAction(null)}
        onEdit={async (ops) => {
          const ok = await onEdit(ops);
          if (ok) setSel([]);
          return ok;
        }}
      />
    </div>
  );
}
