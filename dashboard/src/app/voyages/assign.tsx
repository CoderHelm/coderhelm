"use client";

// Giving voyage items to people, and their answer. One accountable person per
// item and one way it gets done: CoderHelm in the cloud, CoderHelm on their
// machine, or them by hand. Giving someone else an item is a request they
// accept or decline: nothing of theirs runs before their yes, and their machine
// settings still decide where and when.

import { useEffect, useMemo, useState } from "react";
import { SidePanel, ModalCancel } from "@/components/modal";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { CloudIcon, LaptopIcon } from "@/components/icons";
import { voyagesApi, type Accept, type EditOp, type HandoverPreview, type Item, type Person, type RunWhere, type Voyage } from "@/lib/voyages";
import { localApi } from "@/lib/local-runs";
import { currentPersonId, firstName, openWords, personLabel, personMatches } from "@/lib/voyage-people";
import { Chip, PersonIcon, RunPlaceChip } from "./parts";

const first = (name?: string) => (name || "").trim().split(/\s+/)[0] || "They";

/** The answer as people read it, for an item someone else gave. */
export function answerOf(it: Pick<Item, "accept" | "assignee" | "assignee_id" | "assigned_by_id">): Accept {
  if (!it.assignee) return "none";
  if (it.assigned_by_id && it.assigned_by_id === it.assignee_id) return "none";
  return it.accept ?? "none";
}

/** Who has an item, and their answer: "Dana Ortiz · waits for a yes". */
export function AssigneeChip({ item, testId = "assignee-chip" }: { item: Item; testId?: string }) {
  const a = answerOf(item);
  if (!item.assignee) {
    return (
      <span data-testid={testId} data-answer="none" className="text-fg-muted">
        <Chip icon={<PersonIcon size={12} />}>Nobody yet</Chip>
      </span>
    );
  }
  return (
    <span data-testid={testId} data-answer={a} className="inline-flex flex-wrap items-center gap-1">
      <Chip icon={<PersonIcon size={12} />}>{item.assignee}</Chip>
      {a === "pending" && <Chip tone="warn">waits for a yes</Chip>}
      {a === "declined" && <Chip tone="bad" title={item.decline_reason}>declined</Chip>}
    </span>
  );
}

/** How an item gets done, beside its assignee chip: "By hand" rather than their name twice. */
export function HowChip({ item }: { item: Item }) {
  if (!item.runner && item.run_where === "person" && item.assignee) return <span data-testid="run-place" data-kind="person"><Chip icon={<PersonIcon size={12} />}>By hand</Chip></span>;
  return <RunPlaceChip item={item} />;
}

type How = "cloud" | "machine" | "person";

function HowChoice({ value, checked, disabled, onChange, icon, title, sub }: { value: How; checked: boolean; disabled?: string; onChange: (v: How) => void; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <label className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 ${checked ? "border-accent-line bg-accent-soft" : "border-line-strong"} ${disabled ? "opacity-60" : "hover:bg-hover"}`} data-testid={`how-${value}`}>
      <input type="radio" name="assign-how" value={value} checked={checked} disabled={!!disabled} onChange={() => onChange(value)} className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} />
      <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 shrink-0 text-fg-muted [&_svg]:h-full [&_svg]:w-full">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm text-fg">{title}</span>
        <span className={`block text-xs ${disabled ? "text-warn" : "text-fg-muted"}`}>{disabled || sub}</span>
      </span>
    </label>
  );
}

/** An item with a run going now: changing its hands says what happens to that run first. */
export function midRun(i: Pick<Item, "state" | "run_id">): boolean {
  return (i.state === "running" || i.state === "in_review") && !!i.run_id;
}

/**
 * What a change does to runs going now, before the person confirms: each
 * running item's line ("finishes there"), and, where its run is on a
 * machine and it now goes to the cloud, "Move it now" instead.
 */
export function HandoverNote({ preview, moveNow, onMoveNow }: { preview: HandoverPreview | null; moveNow: boolean; onMoveNow: (v: boolean) => void }) {
  if (!preview || preview.mid_run === 0) return null;
  const going = preview.lines.filter((l) => l.mid_run);
  const movable = going.filter((l) => l.can_move_now);
  return (
    <div className="rounded-lg border border-warn-line bg-warn-soft px-3 py-2.5 text-sm" data-testid="handover-note" role="status">
      <p className="font-medium text-fg">{going.length === 1 ? "It is running now" : `${going.length} are running now`}</p>
      <ul className="mt-1 space-y-1 text-fg-secondary">
        {going.map((l) => (
          <li key={l.item_id} data-testid="handover-line">{moveNow && l.can_move_now ? l.move_text : l.text}</li>
        ))}
      </ul>
      {movable.length > 0 && (
        <label className="mt-2 flex items-start gap-2 text-fg">
          <input type="checkbox" checked={moveNow} onChange={(e) => onMoveNow(e.target.checked)} className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} data-testid="handover-move-now" />
          <span>
            Move {movable.length === 1 ? "it" : `those ${movable.length}`} to the cloud now
            <span className="block text-xs text-fg-muted">Otherwise {movable.length === 1 ? "its run finishes" : "their runs finish"} where {movable.length === 1 ? "it is" : "they are"}.</span>
          </span>
        </label>
      )}
    </div>
  );
}

/**
 * "Give to someone": a person (with their machine, GitHub link and load) and
 * how the items get done. One request goes to them for all the items. With
 * `voyageId`, an item that is running now says first what happens to its run.
 */
export function AssignPanel({
  open,
  onOpenChange,
  items,
  onEdit,
  voyageId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: Item[];
  onEdit: (ops: EditOp[]) => Promise<boolean>;
  voyageId?: string;
}) {
  const itemsKey = items.map((i) => i.id).join(",");
  const [people, setPeople] = useState<Person[] | null>(null);
  const [middle, setMiddle] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [who, setWho] = useState<string>("");
  const [how, setHow] = useState<How>("cloud");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<HandoverPreview | null>(null);
  const [moveNow, setMoveNow] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMoveNow(false);
    setFind("");
    setError(null);
    const firstItem = items[0];
    setWho("");
    const w = firstItem?.run_where;
    setHow(w === "machine" || w === "assignee" ? "machine" : w === "person" ? "person" : "cloud");
    voyagesApi
      .listVoyagePeople()
      .then((p) => {
        setPeople(p.people);
        setMiddle(p.middle);
        // Start from who has it now: the member with its id, or for an
        // assignee from Jira (a name, not a member id) the member of that
        // name. Nobody else is picked, and never more than one.
        setWho(firstItem ? currentPersonId(p.people, firstItem) ?? "" : "");
      })
      .catch(() => setError("The team's people couldn't be read. Try again."));
    // Read again when it opens or the items change, not on each render of
    // the page around it (that would clear what's been picked).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemsKey]);

  const person = (who && people?.find((p) => p.id === who)) || null;
  const shown = useMemo(() => {
    return (people ?? []).filter((p) => !!p.id && personMatches(p, find));
  }, [people, find]);
  const machineOff = person && !person.github_linked ? `${firstName(person)} hasn’t linked GitHub yet` : undefined;
  useEffect(() => {
    if (machineOff && how === "machine") setHow("cloud");
  }, [machineOff, how]);

  // Running items: what happens to their runs with this person and way.
  const running = items.filter(midRun);
  const runningKey = running.map((i) => i.id).join(",");
  useEffect(() => {
    if (!open || !voyageId || !runningKey) {
      setPreview(null);
      return;
    }
    let live = true;
    voyagesApi
      .previewVoyageHandover(voyageId, { items: runningKey.split(","), to: who || null, how: (who ? how : null) as RunWhere | null })
      .then((p) => live && setPreview(p))
      .catch(() => live && setPreview(null));
    return () => {
      live = false;
    };
  }, [open, voyageId, runningKey, who, how]);

  const name = person ? firstName(person) : "They";
  const others = person && !person.you;
  const nums = items.map((i) => i.n).join(", ");
  // Their load after this, only when the server counted it.
  const after = person && typeof person.open === "number" ? person.open + items.filter((i) => i.assignee_id !== person.id).length : null;
  const submit = async () => {
    setBusy(true);
    const move = moveNow && !!preview?.can_move_now && how === "cloud";
    const ok = await onEdit([{ op: "assign", items: items.map((i) => i.id), to: who || null, how: (who ? how : null) as RunWhere | null, ...(move ? { move_now: true } : {}) }]);
    setBusy(false);
    if (ok) onOpenChange(false);
  };

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title={items.length === 1 ? `Give ${items[0].n} to someone` : `Give ${items.length} items to someone`}
      description={items.length === 1 ? items[0].title : nums}
      testId="assign-panel"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void submit();
      }}
      footer={
        <>
          <ModalCancel />
          <button type="submit" disabled={busy || !people} className={buttonClass("primary", "md")} data-testid="assign-submit">
            {busy ? "Saving…" : !who ? "Give it to nobody" : others ? `Send ${name} the request` : "Take it"}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {error && <p className="text-sm text-bad">{error}</p>}
        <div>
          <label htmlFor="assign-find" className="text-sm font-medium text-fg">Who</label>
          <input id="assign-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a teammate" className={`${inputClass} mt-1.5`} data-testid="assign-find" />
          <fieldset className="mt-2 space-y-1.5" data-testid="assign-people">
            <legend className="sr-only">Who</legend>
            {!people && !error && <p className="text-sm text-fg-muted">Reading the team…</p>}
            {shown.map((p) => (
              <label key={p.id} className={`flex items-center gap-3 rounded-md border px-3 py-2 ${who === p.id ? "border-accent-line bg-accent-soft" : "border-line"} ${p.can_be_given ? "hover:bg-hover" : "opacity-60"}`} data-testid="assign-person" data-person={p.id}>
                <input type="radio" name="assign-who" value={p.id} checked={who === p.id} disabled={!p.can_be_given} onChange={() => setWho(p.id)} className={`h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-fg" data-testid="assign-person-name">{personLabel(p)}{p.you ? " (you)" : ""}</span>
                  <span className="block text-xs text-fg-muted">
                    {[p.machine ? `${p.machine}${p.machine_online ? " · online" : ""}` : "", openWords(p), p.note].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </label>
            ))}
            <label className={`flex items-center gap-3 rounded-md border px-3 py-2 ${who === "" ? "border-accent-line bg-accent-soft" : "border-line"} hover:bg-hover`} data-testid="assign-nobody">
              <input type="radio" name="assign-who" value="" checked={who === ""} onChange={() => setWho("")} className={`h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} />
              <span className="text-sm text-fg-secondary">Nobody: the voyage’s owner answers for it</span>
            </label>
          </fieldset>
        </div>
        {who && (
          <fieldset className="space-y-1.5">
            <legend className="mb-2 text-sm font-medium text-fg">Done by</legend>
            <HowChoice
              value="machine"
              checked={how === "machine"}
              onChange={setHow}
              disabled={machineOff}
              icon={<LaptopIcon />}
              title={person?.you ? "On your machine" : `On ${name}’s machine`}
              sub={others ? `${name}’s Claude Code and plan. Runs only after ${name} accepts, and ${name}’s machine settings still decide.` : "Your Claude Code and plan. Your machine settings decide where and when."}
            />
            <HowChoice
              value="cloud"
              checked={how === "cloud"}
              onChange={setHow}
              icon={<CloudIcon />}
              title="In the cloud"
              sub={others ? `${name} owns it and reviews it. Nothing of ${name}’s is used, so it can run before ${name} answers.` : "You own it and review it."}
            />
            <HowChoice
              value="person"
              checked={how === "person"}
              onChange={setHow}
              icon={<PersonIcon size={16} />}
              title={person?.you ? "You, by hand" : `${name} by hand`}
              sub={`CoderHelm writes the brief; ${person?.you ? "you do" : `${name} does`} the work and ${person?.you ? "open" : "opens"} the pull request.`}
            />
          </fieldset>
        )}
        <HandoverNote preview={preview} moveNow={moveNow && how === "cloud"} onMoveNow={setMoveNow} />
        {person && others && (
          <p className="text-sm text-fg-muted" data-testid="assign-load">
            {after !== null ? `${name} would answer for ${after} open ${after === 1 ? "item" : "items"}; the team’s middle is ${middle}.` : ""}{person.accepts_without_asking ? ` ${name} accepts items others give without being asked.` : ` ${name} gets one request for ${items.length === 1 ? "it" : "all of them"}.`}
          </p>
        )}
      </div>
    </SidePanel>
  );
}

const REASONS = ["Too much on now", "Not my area", "I’m away"];

/**
 * "Answer": the assignee's yes or no on items given to them, a reason for a
 * no, and their standing yes for items others give them later.
 */
export function AnswerPanel({
  open,
  onOpenChange,
  voyage,
  items,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voyage: Pick<Voyage, "id" | "title" | "settings">;
  items: Item[];
  onDone: (v: Voyage) => void;
}) {
  const itemsKey = items.map((i) => i.id).join(",");
  const [yes, setYes] = useState<Record<string, boolean>>({});
  const [why, setWhy] = useState<Record<string, string>>({});
  const [always, setAlways] = useState(false);
  // Whether you already accept what teammates give you: then there is nothing
  // to offer. Unknown (no machine set up, or not read yet) still offers it.
  const [standing, setStanding] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setYes(Object.fromEntries(items.map((i) => [i.id, true])));
    setWhy({});
    setAlways(false);
    setError(null);
    let live = true;
    localApi
      .me()
      .then((m) => live && setStanding(m.settings?.accept_voyage_items ?? true))
      .catch(() => live && setStanding(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemsKey]);

  const from = [...new Set(items.map((i) => i.assigned_by).filter(Boolean))] as string[];
  const noes = items.filter((i) => yes[i.id] === false);
  const missing = noes.some((i) => !(why[i.id] ?? "").trim());
  const accepted = items.length - noes.length;
  const label = noes.length === 0 ? (items.length === 1 ? "Accept" : `Accept all ${items.length}`) : accepted === 0 ? "Decline" : `Send: ${accepted} accepted, ${noes.length} declined`;
  const how = (i: Item) => {
    const w = i.run_where ?? voyage.settings?.run_where ?? "assignee";
    return w === "cloud" ? "In the cloud: nothing of yours is used" : w === "person" ? "By hand: you do the work" : "On your machine, with your Claude plan";
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await voyagesApi.answerVoyageAssignment(voyage.id, {
        answers: items.map((i) => ({ item: i.id, yes: yes[i.id] !== false, reason: yes[i.id] === false ? (why[i.id] ?? "").trim() : "" })),
        always,
      });
      if (r.refused?.length) setError(r.refused.join(" "));
      else onOpenChange(false);
      onDone(r.voyage);
    } catch {
      setError("Your answer wasn't saved. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title={from.length === 1 ? `Answer ${first(from[0])}` : "Answer"}
      description={`${from.length === 1 ? `From ${from[0]}, in` : "In"} ${voyage.title}`}
      testId="answer-panel"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !missing) void submit();
      }}
      footer={
        <>
          {standing !== true && accepted > 0 && (
            <label className="mr-auto flex min-w-0 items-start gap-2 text-sm text-fg max-sm:order-last" data-testid="answer-always-row">
              <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} data-testid="answer-always" />
              <span className="min-w-0">
                Accept items teammates give me from now on
                <span className="block text-xs text-fg-muted">Off, they never run on your machine until you accept. Change it on Your machine.</span>
              </span>
            </label>
          )}
          <ModalCancel />
          <button type="submit" disabled={busy || missing} className={`${buttonClass("primary", "md")} whitespace-nowrap`} data-testid="answer-submit">
            {busy ? "Sending…" : label}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <ul className="divide-y divide-line">
          {items.map((i) => {
            const no = yes[i.id] === false;
            return (
              <li key={i.id} className="py-3" data-testid="answer-item" data-item={i.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 text-sm text-fg"><span className="text-fg-muted text-numeric">{i.n}</span> {i.title}</p>
                  <div role="radiogroup" aria-label={`Your answer on ${i.n}`} className="inline-flex shrink-0 rounded-md border border-line-strong p-0.5 text-xs">
                    <button type="button" role="radio" aria-checked={!no} onClick={() => setYes((y) => ({ ...y, [i.id]: true }))} className={`rounded px-2.5 py-1 ${!no ? "bg-control text-fg" : "text-fg-muted hover:text-fg"} ${focusRing}`} data-testid="answer-yes">Accept</button>
                    <button type="button" role="radio" aria-checked={no} onClick={() => setYes((y) => ({ ...y, [i.id]: false }))} className={`rounded px-2.5 py-1 ${no ? "bg-bad-soft text-bad" : "text-fg-muted hover:text-fg"} ${focusRing}`} data-testid="answer-no">Decline</button>
                  </div>
                </div>
                <p className="mt-0.5 text-xs text-fg-muted">{how(i)}</p>
                {no && (
                  <div className="mt-2 space-y-1.5">
                    <p className="text-xs font-medium text-fg">Why</p>
                    <div className="flex flex-wrap gap-1.5">
                      {REASONS.map((r) => (
                        <button key={r} type="button" onClick={() => setWhy((w) => ({ ...w, [i.id]: r }))} className={`rounded-sm border px-1.5 text-xs ${why[i.id] === r ? "border-accent-line bg-accent-soft text-accent-strong" : "border-line-strong text-fg-secondary hover:bg-hover"} ${focusRing}`}>
                          {r}
                        </button>
                      ))}
                    </div>
                    <input value={why[i.id] ?? ""} onChange={(e) => setWhy((w) => ({ ...w, [i.id]: e.target.value }))} placeholder="Or say why in words" aria-label={`Why you decline ${i.n}`} className={inputClass} data-testid="answer-why" />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {error && <p className="text-sm text-bad" role="alert">{error}</p>}
      </div>
    </SidePanel>
  );
}
