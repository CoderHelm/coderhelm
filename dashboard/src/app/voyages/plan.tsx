"use client";

// The voyage's plan: its items in the steps they run in. Items of one step
// run together (up to the team's limit); a step starts when what it waits
// on is done. Each row says only what is there, and a person changes who
// has it, where it runs and what it waits on right on the row. Drag a row
// (or move its handle with the arrow keys) to change the order; CoderHelm
// suggests an order from the files items change, and a person's own order
// always wins.

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { CheckIcon } from "@/components/icons";
import { voyagesApi, type EditOp, type Item, type Person, type Voyage } from "@/lib/voyages";
import { afterText, doneHow, isDone, live, milestoneRank, pillWords, stepNote, steps, suggestOrder, whereWords, waitsOn } from "@/lib/voyage-plan";
import { currentPersonId, openWords, personLabel, personMatches } from "@/lib/voyage-people";
import { Chip, GripIcon, ItemStatePill, PersonIcon, RunIcon, SIZE_LABEL, SparkleIcon, runPlace } from "./parts";
import { VoyageHands } from "./voyage-menu";

// ── People, read once per page ───────────────────────────────────────

let peopleRead: Promise<Person[]> | null = null;
function usePeople(when: boolean): { people: Person[] | null; error: boolean } {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!when || people) return;
    let on = true;
    peopleRead ??= voyagesApi.listVoyagePeople().then((p) => p.people);
    peopleRead
      .then((p) => on && setPeople(p))
      .catch(() => {
        peopleRead = null;
        if (on) setError(true);
      });
    return () => {
      on = false;
    };
  }, [when, people]);
  return { people, error };
}

/** A person's mark: filled when someone has it, faint for nobody. */
function Avatar({ name }: { name?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-3.5 [&_svg]:w-3.5 ${name ? "text-accent" : "text-fg-subtle"}`}>
      <PersonIcon size={14} />
    </span>
  );
}


// ── Who has it ───────────────────────────────────────────────────────

/** The assignee, as a button that opens a person picker; writes to the ticket too. */
export function PersonButton({ item, onEdit, disabled }: { item: Item; onEdit?: (ops: EditOp[]) => Promise<boolean>; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const { people, error } = usePeople(open);
  // A member given the item before their record had a name still has it.
  const name = item.assignee?.trim() || (item.assignee_id ? "A teammate without a name" : "");
  const label = name || "Unassigned";
  if (!onEdit) {
    return (
      <span className="inline-flex min-h-7 max-w-full items-center gap-1.5 px-1 text-xs text-fg-secondary" data-testid="assignee">
        <Avatar name={name} />
        <span className="truncate">{label}</span>
      </span>
    );
  }
  const shown = (people ?? []).filter((p) => p.can_be_given && !!p.id && personMatches(p, find));
  // One tick at most: the member the item names, or "Unassigned" when nobody has it.
  const current = currentPersonId(people, item);
  const pick = async (to: string | null) => {
    setOpen(false);
    setFind("");
    // The same person again (or nobody again) saves nothing.
    if (to ? to === current : !name && !item.assignee_id) return;
    await onEdit([{ op: "assign", items: [item.id], to }]);
  };
  const ticket = item.ticket?.tracker === "jira" ? "Jira" : item.ticket?.tracker === "github" ? "GitHub" : "";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" disabled={disabled} className={`${buttonClass("secondary", "sm")} max-w-full gap-1.5`} data-testid="assignee" aria-label={`${label}: change who has it`}>
          <Avatar name={name} />
          <span className="truncate">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 max-w-[calc(100vw-1rem)] overflow-y-auto p-2" data-testid="person-picker">
        <input autoFocus value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a teammate" aria-label="Find a teammate" className={inputClass} data-testid="person-find" />
        <ul className="mt-2 space-y-0.5" role="listbox" aria-label="Assign to">
          <li>
            <button type="button" role="option" aria-selected={!name} onClick={() => void pick(null)} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-control ${focusRing}`} data-testid="person-option" data-person="">
              <Avatar />
              <span className="flex-1 text-fg">Unassigned</span>
              {!name && <CheckMarkSmall />}
            </button>
          </li>
          {!people && !error && <li className="px-2 py-1.5 text-xs text-fg-muted">Reading the team…</li>}
          {error && <li className="px-2 py-1.5 text-xs text-bad">The team couldn&rsquo;t be read. Close and try again.</li>}
          {people && !error && !shown.length && <li className="px-2 py-1.5 text-xs text-fg-muted">{find.trim() ? "Nobody on the team matches." : "Nobody else on the team can be given work."}</li>}
          {shown.map((p) => {
            const on = p.id === current;
            const label = personLabel(p);
            const load = openWords(p);
            return (
              <li key={p.id}>
                <button type="button" role="option" aria-selected={on} onClick={() => void pick(p.id)} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-control ${focusRing}`} data-testid="person-option" data-person={p.id}>
                  <Avatar name={label} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-fg" data-testid="person-name">
                      {label}
                      {p.you ? " (you)" : ""}
                    </span>
                    {load && <span className="block text-xs text-fg-muted" data-testid="person-load">{load}</span>}
                  </span>
                  {on && <CheckMarkSmall />}
                </button>
              </li>
            );
          })}
        </ul>
        {ticket && <p className="mt-2 border-t border-line px-2 pt-2 text-xs text-fg-muted">Also changes the assignee on {item.ticket?.key} in {ticket}.</p>}
      </PopoverContent>
    </Popover>
  );
}

function CheckMarkSmall() {
  return (
    <span aria-hidden="true" className="inline-flex h-3.5 w-3.5 shrink-0 text-accent [&_svg]:h-full [&_svg]:w-full">
      <CheckIcon />
    </span>
  );
}

// ── Where it runs ────────────────────────────────────────────────────

/** Where an item runs, in plain words: "Cloud", "Dana's MacBook", "By hand". */
export function whereOfItem(item: Item): { kind: "cloud" | "machine" | "person" | "ask"; label: string } {
  if (!item.runner && item.run_on) {
    const machine = item.run_on.startsWith("machine:");
    return { kind: machine ? "machine" : "cloud", label: machine ? item.run_on_label || "A chosen machine" : "Cloud" };
  }
  if (!item.runner && item.run_where === "person" && item.assignee) return { kind: "person", label: "By hand" };
  const p = runPlace(item);
  return { kind: p.kind, label: whereWords(p) };
}

/** Where it runs, as a button that opens Run on. */
export function WhereButton({ item, onOpen }: { item: Item; onOpen?: () => void }) {
  const p = whereOfItem(item);
  const body = (
    <>
      <span className="shrink-0 text-fg-muted">
        <RunIcon kind={p.kind} size={12} />
      </span>
      <span className="truncate">{p.label}</span>
    </>
  );
  if (!onOpen) {
    return (
      <span className="inline-flex min-h-7 items-center gap-1.5 px-1 text-xs text-fg-secondary" data-testid="item-where" data-kind={p.kind}>
        {body}
      </span>
    );
  }
  return (
    <button type="button" onClick={onOpen} className={`${buttonClass("secondary", "sm")} max-w-full gap-1.5`} data-testid="item-where" data-kind={p.kind} aria-label={`${p.label}: change where it runs`}>
      {body}
    </button>
  );
}

// ── What it waits on ─────────────────────────────────────────────────

/** "After…": tick the items this one waits on. Rules that close a loop are refused by the server and said. */
export function AfterButton({
  item,
  items,
  onEdit,
  open: openProp,
  onOpenChange,
  keyOf,
  short = false,
}: {
  item: Item;
  items: Item[];
  /** Name what it waits on by key even when it is one item (a small card has no room for a title). */
  short?: boolean;
  /** How a list names an item ("2.3" in the breakdown); its ticket key by default. */
  keyOf?: (i: Item) => string;
  onEdit?: (ops: EditOp[]) => Promise<boolean>;
  /** Kept by the list when a tick moves the row to another step (the row is drawn again there). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [openSelf, setOpenSelf] = useState(false);
  const open = openProp ?? openSelf;
  const setOpen = onOpenChange ?? setOpenSelf;
  const [find, setFind] = useState("");
  const [pending, setPending] = useState<Map<string, boolean>>(new Map());
  const text = afterText(item, items, keyOf ? (i) => keyOf(i as Item) : undefined, short);
  const deps = new Set((item.depends_on ?? []).map((d) => d.item));
  if (!onEdit) return text ? <span className="text-xs text-fg-muted" data-testid="after">{text}</span> : null;
  const q = find.trim().toLowerCase();
  const choices = live(items).filter((i) => i.id !== item.id && (!q || `${i.key} ${i.title}`.toLowerCase().includes(q)));
  // The tick shows at once; the server's answer (or a refusal) settles it.
  const ticked = (id: string) => pending.get(id) ?? deps.has(id);
  const toggle = (other: Item) => {
    const on = ticked(other.id);
    setPending((p) => new Map(p).set(other.id, !on));
    void onEdit([on ? { op: "remove_rule", item: item.id, after: other.id } : { op: "add_rule", item: item.id, after: other.id }]).finally(() =>
      setPending((p) => {
        const n = new Map(p);
        n.delete(other.id);
        return n;
      }),
    );
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`inline max-w-full whitespace-normal rounded text-left text-xs underline decoration-dotted underline-offset-4 hover:text-fg max-md:min-h-9 ${focusRing} ${text ? "text-fg-secondary decoration-line-strong" : "text-fg-muted decoration-line"}`}
          data-testid="after" aria-label={text ? `${text}: change what it waits on` : "After…: set what it waits on"}>
          <span>{text || "After…"}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-1rem)] overflow-y-auto p-2" data-testid="after-picker">
        <p className="px-1 pb-2 text-xs text-fg-muted">
          {item.key} starts after the ticked items are done.
          {item.ticket?.tracker === "jira" ? " Each one is a “blocks” link in Jira too." : ""}
        </p>
        <input autoFocus value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find an item" aria-label="Find an item" className={inputClass} />
        <ul className="mt-2 space-y-0.5">
          {choices.map((o) => {
            const on = ticked(o.id);
            return (
              <li key={o.id}>
                <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-control" data-testid="after-option" data-item={o.id}>
                  <input type="checkbox" checked={on} onChange={() => toggle(o)} className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} />
                  <span className="min-w-0">
                    <span className="mr-1.5 text-xs text-fg-muted text-numeric">{o.key}</span>
                    <span className="text-fg [overflow-wrap:anywhere]">{o.title}</span>
                    {isDone(o) && <span className="ml-1.5 text-xs text-fg-muted">done</span>}
                  </span>
                </label>
              </li>
            );
          })}
          {!choices.length && <li className="px-2 py-1.5 text-xs text-fg-muted">No other items match.</li>}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

// ── One row ──────────────────────────────────────────────────────────

export interface RowActions {
  onEdit: (ops: EditOp[]) => Promise<boolean>;
  onRunOn: (item: Item) => void;
  /** The item whose After… picker is open, kept across steps. */
  afterOpen?: string | null;
  setAfterOpen?: (id: string | null) => void;
}

/**
 * One item: key and title (opens the item), then only the facts it has
 * ("After Show refunds API · Medium"), and who has it, where it runs and
 * its state as buttons. A done item says Done and how, in small words.
 */
export function PlanRow({
  item,
  items,
  href,
  actions,
  grip,
  next = false,
}: {
  item: Item;
  items: Item[];
  href: string;
  actions?: RowActions;
  grip?: ReactNode;
  next?: boolean;
}) {
  const done = isDone(item);
  const how = doneHow(item);
  const open = !done && item.state !== "dropped";
  const label = done ? undefined : pillWords(item, next);
  const facts = [open && item.size ? SIZE_LABEL[item.size] : "", open && item.repo ? item.repo : ""].filter(Boolean);
  const byHandInJira = !!item.tracker_in_progress;
  // Blocked now: what it waits on that isn't done yet, named on the row.
  const blockers = open ? waitsOn(item, items) : [];
  return (
    <div className="group/row flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2" data-testid="plan-row" data-key={item.key} data-state={item.state}>
      {grip}
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm">
          {item.ticket?.url ? (
            <a href={item.ticket.url} target="_blank" rel="noreferrer" className={`mr-2 rounded text-xs text-fg-muted text-numeric hover:text-fg hover:underline underline-offset-4 ${focusRing}`}>
              {item.key}
              <span className="sr-only"> (opens {item.ticket.tracker === "jira" ? "Jira" : "GitHub"})</span>
            </a>
          ) : (
            <span className="mr-2 text-xs text-fg-muted text-numeric">{item.key}</span>
          )}
          <Link href={href} scroll={false} className={`rounded font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline ${done ? "text-fg-secondary" : "text-fg"} ${focusRing}`} data-testid="plan-title">
            {item.title}
          </Link>
        </p>
        {done
          ? how &&
            how !== "Done" && (
              <p className="mt-0.5 text-xs text-fg-muted" data-testid="plan-facts">
                {how}
              </p>
            )
          : (facts.length > 0 || open) && (
              <p className="mt-0.5 text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="plan-facts">
                {facts.join(" · ")}
                {open && (actions || afterText(item, items)) && (
                  // With nothing to wait on, "After…" shows on hover or focus (and not on a phone, where rows stay short).
                  <span className={afterText(item, items) ? "" : "max-sm:hidden md:opacity-0 md:group-hover/row:opacity-100 md:group-focus-within/row:opacity-100 md:has-[[data-state=open]]:opacity-100"}>
                    {facts.length > 0 && <span aria-hidden="true"> · </span>}
                    <AfterButton
                      item={item}
                      items={items}
                      onEdit={actions?.onEdit}
                      open={actions?.setAfterOpen ? actions.afterOpen === item.id : undefined}
                      onOpenChange={actions?.setAfterOpen ? (o) => actions.setAfterOpen!(o ? item.id : null) : undefined}
                    />
                  </span>
                )}
              </p>
            )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-sm:w-full">
        {open && <PersonButton item={item} onEdit={actions?.onEdit} />}
        {open && !byHandInJira && <WhereButton item={item} onOpen={actions ? () => actions.onRunOn(item) : undefined} />}
        {blockers.length > 0 && (
          <span data-testid="waiting-on" title={blockers.map((b) => `${b.key} ${b.title}`).join(", ")}>
            <Chip tone="warn">
              Waiting on {blockers[0].key}
              {blockers.length > 1 ? ` +${blockers.length - 1}` : ""}
            </Chip>
          </span>
        )}
        <span className="ml-auto inline-flex justify-end sm:ml-1 sm:min-w-24">
          <ItemStatePill state={item.state ?? "not_started"} label={label} />
        </span>
      </div>
    </div>
  );
}

// ── The suggestion ───────────────────────────────────────────────────

/** CoderHelm's suggested order, with its reason, to use in one click or leave. */
export function Suggestion({ v, onEdit }: { v: Voyage; onEdit?: (ops: EditOp[]) => Promise<boolean> }) {
  const s = useMemo(() => suggestOrder(v.items ?? []), [v.items]);
  const sig = s.rules.map((r) => `${r.after}>${r.item}`).join(",");
  const key = `voyage-suggestion-left:${v.id}`;
  const [left, setLeft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      setLeft(window.localStorage.getItem(key));
    } catch {
      setLeft(null);
    }
  }, [key]);
  if (!s.rules.length || !onEdit || left === sig) return null;
  const use = async () => {
    setBusy(true);
    await onEdit(s.rules.map((r) => ({ op: "add_rule", item: r.item, after: r.after })));
    setBusy(false);
  };
  const leave = () => {
    try {
      window.localStorage.setItem(key, sig);
    } catch {
      // A private window: it shows again next time.
    }
    setLeft(sig);
  };
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-lg border border-accent-line bg-accent-soft px-4 py-3" data-testid="order-suggestion" role="region" aria-label="Suggested order">
      <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 shrink-0 text-accent-strong [&_svg]:h-full [&_svg]:w-full">
        <SparkleIcon />
      </span>
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-medium text-fg">Suggested order</p>
        <p className="mt-0.5 text-sm text-fg-secondary" data-testid="suggestion-text">
          {s.sentence}
        </p>
        <p className="mt-1 text-xs text-fg-muted">From the files each item changes. Your own order stays as it is.</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" onClick={leave} className={buttonClass("ghost", "sm")} data-testid="suggestion-leave">
          Not now
        </button>
        <button type="button" onClick={() => void use()} disabled={busy} className={buttonClass("primary", "sm")} data-testid="suggestion-use">
          {busy ? "Saving…" : "Use this order"}
        </button>
      </div>
    </div>
  );
}

// ── The steps ────────────────────────────────────────────────────────

/**
 * The plan in steps. Open items first, step by step; done items fold into
 * one line at the end ("12 done"), open on a click. A person with edit
 * rights drags a row (or its handle with the arrow keys) to change the
 * order, and changes who has it, where it runs and what it waits on.
 */
export function PlanSteps({
  v,
  onEdit,
  hrefFor,
  canEdit,
  onVoyage,
}: {
  v: Voyage;
  onEdit: (ops: EditOp[]) => Promise<boolean>;
  hrefFor: (id: string) => string;
  canEdit: boolean;
  onVoyage?: (v: Voyage) => void;
}) {
  const items = useMemo(() => live(v.items ?? []), [v.items]);
  const plan = useMemo(() => steps(items, milestoneRank(v.milestones)), [items, v.milestones]);
  const done = useMemo(() => items.filter(isDone).sort((a, b) => (a.n ?? a.key).localeCompare(b.n ?? b.key, undefined, { numeric: true })), [items]);
  const [showDone, setShowDone] = useState(false);
  const [runOn, setRunOn] = useState<Item | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [more, setMore] = useState<Set<number>>(new Set());
  const parallel = v.settings.parallel ?? 3;
  const [afterOpen, setAfterOpen] = useState<string | null>(null);
  const actions: RowActions | undefined = canEdit ? { onEdit, onRunOn: (i) => setRunOn(i), afterOpen, setAfterOpen } : undefined;
  const nextId = ["running", "paused", "over_budget", "breakdown", "creating"].includes(v.state) ? plan[0]?.items.find((i) => ["ready", "not_started", "waiting"].includes(i.state ?? "not_started") && !i.tracker_in_progress)?.id : undefined;
  const msOf = (id: string) => items.find((i) => i.id === id)?.milestone_id ?? "";
  const posOf = (id: string) => {
    const it = items.find((i) => i.id === id);
    if (!it) return 1;
    const same = items.filter((i) => i.milestone_id === it.milestone_id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return same.findIndex((i) => i.id === id) + 1;
  };
  /** Puts `id` where `target` is now (before it). */
  const moveBefore = (id: string, target: string) => {
    if (id === target) return;
    void onEdit([{ op: "move", items: [id], milestone: msOf(target), position: posOf(target) }]).then(() =>
      requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-plan-item="${id}"] [data-testid="plan-grip"]`)?.focus()),
    );
  };
  const keyMove = (list: Item[], k: number, dir: -1 | 1) => {
    const to = list[k + dir];
    if (!to) return;
    if (dir < 0) moveBefore(list[k].id, to.id);
    else {
      const after = list[k + 2];
      if (after) moveBefore(list[k].id, after.id);
      else void onEdit([{ op: "move", items: [list[k].id], milestone: msOf(to.id), position: posOf(to.id) + 1 }]);
    }
  };

  if (!items.length) {
    return <p className="rounded-lg border border-line bg-surface px-4 py-6 text-sm text-fg-muted">No items yet.</p>;
  }
  const LIMIT = 8;
  return (
    <div className="space-y-4" data-testid="plan-steps">
      {plan.map((s) => {
        const many = s.items.length > LIMIT + 2 && !more.has(s.n);
        const shown = many ? s.items.slice(0, LIMIT) : s.items;
        const running = s.items.filter((i) => i.state === "running" || i.state === "in_review").length;
        return (
          <section key={s.n} className="rounded-lg border border-line bg-surface" data-testid="plan-step" data-step={s.n} aria-labelledby={`step-${s.n}`}>
            <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-2.5">
              <h3 id={`step-${s.n}`} className="text-section-title text-fg">
                {plan.length > 1 ? `Step ${s.n}` : "To do"}
                <span className="ml-2 text-xs font-normal text-fg-muted text-numeric">
                  {s.items.length === 1 ? "1 item" : `${s.items.length} items`}
                </span>
              </h3>
              <p className="text-xs text-fg-muted" data-testid="step-note">
                {stepNote(s.n, s.items.length)}
                {s.n === 1 && s.items.length > 1 ? `, ${parallel} at a time` : ""}
                {running ? ` · ${running} running` : ""}
              </p>
            </header>
            <ul className="divide-y divide-line">
              {shown.map((it, k) => (
                <li
                  key={it.id}
                  data-plan-item={it.id}
                  className={`flex px-3 py-2.5 sm:px-4 ${over === it.id && drag !== it.id ? "shadow-[inset_0_2px_0_var(--ch-accent-solid)]" : ""}`}
                  draggable={canEdit}
                  onDragStart={(e) => {
                    setDrag(it.id);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", it.id);
                  }}
                  onDragOver={(e) => {
                    if (!drag) return;
                    e.preventDefault();
                    if (over !== it.id) setOver(it.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = drag;
                    setDrag(null);
                    setOver(null);
                    if (from) moveBefore(from, it.id);
                  }}
                  onDragEnd={() => {
                    setDrag(null);
                    setOver(null);
                  }}
                >
                  <PlanRow
                    item={it}
                    items={items}
                    href={hrefFor(it.id)}
                    actions={actions}
                    next={it.id === nextId}
                    grip={
                      canEdit ? (
                        <button
                          type="button"
                          data-testid="plan-grip"
                          aria-label={`Move ${it.key}. Arrow up or down.`}
                          onKeyDown={(e) => {
                            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                              e.preventDefault();
                              keyMove(s.items, k, e.key === "ArrowUp" ? -1 : 1);
                            }
                          }}
                          className={`-ml-1 flex h-7 w-6 shrink-0 cursor-grab items-center justify-center self-start rounded text-fg-subtle hover:text-fg max-sm:hidden ${focusRing}`}
                        >
                          <GripIcon />
                        </button>
                      ) : undefined
                    }
                  />
                </li>
              ))}
            </ul>
            {many && (
              <button type="button" onClick={() => setMore((m) => new Set(m).add(s.n))} className={`w-full border-t border-line px-4 py-2 text-left text-xs text-fg-muted hover:bg-hover hover:text-fg ${focusRing}`} data-testid="step-more">
                Show {s.items.length - LIMIT} more
              </button>
            )}
          </section>
        );
      })}
      {done.length > 0 && (
        <section className="rounded-lg border border-line bg-surface" data-testid="plan-done">
          <button type="button" aria-expanded={showDone} onClick={() => setShowDone((x) => !x)} className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left ${focusRing}`}>
            <span className="text-section-title text-fg">
              Done
              <span className="ml-2 text-xs font-normal text-fg-muted text-numeric">{done.length === 1 ? "1 item" : `${done.length} items`}</span>
            </span>
            <span className="text-xs text-fg-muted">{showDone ? "Hide" : "Show"}</span>
          </button>
          {showDone && (
            <ul className="divide-y divide-line border-t border-line">
              {done.map((it) => (
                <li key={it.id} className="flex px-3 py-2.5 sm:px-4">
                  <PlanRow item={it} items={items} href={hrefFor(it.id)} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <VoyageHands voyageId={v.id} voyage={v} what={runOn ? "run_on" : null} items={runOn ? [runOn] : undefined} onClose={() => setRunOn(null)} onVoyage={onVoyage} />
    </div>
  );
}
