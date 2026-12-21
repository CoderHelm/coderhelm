"use client";

// Who answers for a voyage and where its items run, from a list row's menu
// or the voyage page: change the owner, give items to someone (the shared
// "Give to someone" panel), and "Run on" for the voyage or some of its
// items (the shared Run on menu). A change to an item that is running says
// first what happens to its run.

import { useEffect, useMemo, useState } from "react";
import { Modal, ModalCancel } from "@/components/modal";
import type { MenuAction } from "@/components/menu";
import { RunOnSelect } from "@/components/local/run-on";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { voyagesApi, type EditOp, type HandoverPreview, type Item, type Person, type Voyage, type VoyageSummary } from "@/lib/voyages";
import { firstName, openWords, personLabel } from "@/lib/voyage-people";
import { isMidRun, itemRunOnWords, openItems, ownerChoices, rowMenuEntries, runOnValueOf, voyageRunOnWords, whereOf, type HandsWhat } from "@/lib/voyage-hands";
import { AssignPanel, HandoverNote } from "./assign";

export type { HandsWhat } from "@/lib/voyage-hands";

/** A voyage row's menu: change the owner, give items, Run on. A finished voyage has none. */
export function voyageRowMenu(v: Pick<VoyageSummary, "state" | "owner_name">, open: (what: HandsWhat) => void): MenuAction[] {
  return rowMenuEntries(v).map((e) => ({ label: e.label, note: e.note, onSelect: () => open(e.what) }));
}

const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/**
 * The dialogs a row menu or the voyage page opens. Pass `voyage` when the page
 * has it; from a list row it is read when a dialog opens. `items` narrows
 * "Run on" and "Give" to those items (the voyage page's selection).
 */
export function VoyageHands({
  voyageId,
  voyage,
  what,
  items,
  onClose,
  onVoyage,
}: {
  voyageId: string;
  voyage?: Voyage | null;
  what: HandsWhat | null;
  items?: Item[];
  onClose: () => void;
  onVoyage?: (v: Voyage) => void;
}) {
  const [read, setRead] = useState<Voyage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const v = voyage ?? read;
  useEffect(() => {
    if (!what || voyage) return;
    let live = true;
    setError(null);
    voyagesApi
      .getVoyage(voyageId)
      .then((r) => live && setRead(r))
      .catch((e) => live && setError(errorText(e, "The voyage didn't load. Try again.")));
    return () => {
      live = false;
    };
  }, [what, voyage, voyageId]);
  const done = (next: Voyage) => {
    setRead(next);
    onVoyage?.(next);
  };
  if (!what) return null;
  if (!v) {
    return (
      <Modal open onOpenChange={(o) => !o && onClose()} title="One moment" sheet testId="voyage-hands-loading">
        <p className="text-sm text-fg-muted" role="status">{error ?? "Reading the voyage…"}</p>
      </Modal>
    );
  }
  if (what === "owner") return <OwnerDialog v={v} onClose={onClose} onDone={done} />;
  if (what === "run_on") return <RunOnDialog v={v} items={items} onClose={onClose} onDone={done} />;
  return <GiveItems v={v} items={items} onClose={onClose} onDone={done} />;
}

/** "Change owner": a member who isn't read-only; the owner answers for the voyage. */
function OwnerDialog({ v, onClose, onDone }: { v: Voyage; onClose: () => void; onDone: (v: Voyage) => void }) {
  const { toast } = useToast();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [to, setTo] = useState(v.owner);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    voyagesApi
      .listVoyagePeople()
      .then((p) => setPeople(p.people))
      .catch(() => setError("The team's people couldn't be read. Try again."));
  }, []);
  const choices = useMemo(() => ownerChoices(people ?? [], v.owner), [people, v.owner]);
  const pick = (to && choices.find((p) => p.id === to)) || undefined;
  const submit = async () => {
    if (!pick || pick.current) return;
    setBusy(true);
    setError(null);
    try {
      const next = await voyagesApi.changeVoyageOwner(v.id, { to });
      onDone(next);
      toast(`${personLabel(pick)} owns ${v.title} now.`);
      onClose();
    } catch (e) {
      setError(errorText(e, "The owner wasn't changed. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="Change owner"
      description={`${v.title}. The owner answers for the voyage: what needs someone and the daily digest go to them.`}
      testId="owner-dialog"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void submit();
      }}
      footer={
        <>
          <ModalCancel />
          <button type="submit" disabled={busy || !pick || pick.current} className={buttonClass("primary", "md")} data-testid="owner-submit">
            {busy ? "Saving…" : pick && !pick.current ? `Make ${firstName(pick)} the owner` : "Pick someone"}
          </button>
        </>
      }
    >
      <fieldset className="space-y-1.5" data-testid="owner-people">
        <legend className="sr-only">Owner</legend>
        {!people && !error && <p className="text-sm text-fg-muted">Reading the team…</p>}
        {choices.map((p) => (
          <label key={p.id} className={`flex items-center gap-3 rounded-md border px-3 py-2 ${to === p.id ? "border-accent-line bg-accent-soft" : "border-line"} hover:bg-hover`} data-testid="owner-person" data-person={p.id}>
            <input type="radio" name="owner" value={p.id} checked={to === p.id} onChange={() => setTo(p.id)} className={`h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-fg" data-testid="owner-person-name">{personLabel(p)}{p.you ? " (you)" : ""}</span>
              {(p.current || openWords(p)) && <span className="block text-xs text-fg-muted">{p.current ? "Owns it now" : openWords(p)}</span>}
            </span>
          </label>
        ))}
        {error && <p className="text-sm text-bad" role="alert" data-testid="owner-error">{error}</p>}
      </fieldset>
    </Modal>
  );
}

/** "Give items to someone" from the row menu: pick the items, then the shared Give panel. */
function GiveItems({ v, items, onClose, onDone }: { v: Voyage; items?: Item[]; onClose: () => void; onDone: (v: Voyage) => void }) {
  const { toast } = useToast();
  const open = useMemo(() => openItems(v.items), [v.items]);
  const [sel, setSel] = useState<string[]>(() => (items ?? []).map((i) => i.id));
  const [giving, setGiving] = useState<Item[] | null>(items?.length ? items : null);
  const onEdit = async (ops: EditOp[]) => {
    try {
      const r = await voyagesApi.editVoyageBreakdown(v.id, { ops });
      onDone(r.voyage);
      if (r.refused.length) {
        toast(r.refused.join(" "), "error");
        return false;
      }
      toast(r.notes.length ? r.notes.join(" ") : "Given. They see it in For you.");
      return true;
    } catch (e) {
      toast(errorText(e, "That didn't save. Try again."), "error");
      return false;
    }
  };
  if (giving) {
    return <AssignPanel open onOpenChange={(o) => !o && onClose()} items={giving} onEdit={onEdit} voyageId={v.id} />;
  }
  const chosen = open.filter((i) => sel.includes(i.id));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="Give items to someone"
      description={`${v.title}: pick the items, then who and how they get done.`}
      wide="md"
      testId="give-items-dialog"
      onSubmit={(e) => {
        e.preventDefault();
        if (chosen.length) setGiving(chosen);
      }}
      footer={
        <>
          <ModalCancel />
          <button type="submit" disabled={!chosen.length} className={buttonClass("primary", "md")} data-testid="give-items-next">
            {chosen.length ? `Give ${chosen.length === 1 ? chosen[0].n : `${chosen.length} items`}…` : "Pick items"}
          </button>
        </>
      }
    >
      {open.length === 0 ? (
        <p className="text-sm text-fg-muted">Every item has finished.</p>
      ) : (
        <fieldset className="space-y-1" data-testid="give-items">
          <legend className="sr-only">Items</legend>
          <label className="flex items-center gap-3 px-3 py-1.5 text-sm text-fg-secondary">
            <input
              type="checkbox"
              checked={chosen.length === open.length}
              onChange={(e) => setSel(e.target.checked ? open.map((i) => i.id) : [])}
              className={`h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`}
              data-testid="give-items-all"
            />
            All {open.length}
          </label>
          {open.map((i) => (
            <label key={i.id} className={`flex items-start gap-3 rounded-md border px-3 py-2 ${sel.includes(i.id) ? "border-accent-line bg-accent-soft" : "border-line"} hover:bg-hover`} data-testid="give-item" data-item={i.id}>
              <input
                type="checkbox"
                checked={sel.includes(i.id)}
                onChange={(e) => setSel((s) => (e.target.checked ? [...s, i.id] : s.filter((x) => x !== i.id)))}
                className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-fg"><span className="text-fg-muted text-numeric">{i.n}</span> {i.title}</span>
                <span className="block text-xs text-fg-muted">{[i.assignee || "Nobody yet", isMidRun(i) ? "running now" : ""].filter(Boolean).join(" · ")}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </Modal>
  );
}

/** "Run on" for the voyage (its items' default) or for the given items. */
function RunOnDialog({ v, items, onClose, onDone }: { v: Voyage; items?: Item[]; onClose: () => void; onDone: (v: Voyage) => void }) {
  const { toast } = useToast();
  const forItems = !!items?.length;
  const saved = forItems ? (items!.length === 1 ? runOnValueOf(items![0].run_on) : null) : runOnValueOf(v.settings.run_on);
  const [value, setValue] = useState<string | null>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<HandoverPreview | null>(null);
  const [moveNow, setMoveNow] = useState(false);
  const repos = [...new Set((forItems ? items! : v.items ?? []).map((i) => i.repo).filter(Boolean))];
  const repo = repos.length === 1 ? repos[0] : undefined;
  // The runs this change reaches: the items, or the voyage's items that follow it.
  const reached = (forItems ? items! : (v.items ?? []).filter((i) => !i.run_on)).filter(isMidRun);
  const where = whereOf(value);
  const changed = value !== saved;
  useEffect(() => {
    if (!changed || reached.length === 0) {
      setPreview(null);
      return;
    }
    let live = true;
    voyagesApi
      .previewVoyageHandover(v.id, { items: reached.map((i) => i.id), where })
      .then((p) => live && setPreview(p))
      .catch(() => live && setPreview(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.id, where, changed, reached.map((i) => i.id).join(",")]);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await voyagesApi.setVoyageRunOn(v.id, { where, items: forItems ? items!.map((i) => i.id) : [], move_now: moveNow && !!preview?.can_move_now });
      onDone(next);
      const words = forItems ? itemRunOnWords(next.items?.find((i) => i.id === items![0].id) ?? {}, next.settings) : voyageRunOnWords(next.settings);
      toast(`Run on: ${words}.`);
      onClose();
    } catch (e) {
      setError(errorText(e, "That wasn't saved. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const title = forItems ? (items!.length === 1 ? `Run on for ${items![0].n}` : `Run on for ${items!.length} items`) : "Run on for this voyage";
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={
        forItems
          ? `Where ${items!.length === 1 ? "it runs" : "they run"}, over the voyage's choice (${voyageRunOnWords(v.settings)}).`
          : "Where its items run, unless one says otherwise. A machine runs them only while its owner allows voyage items there; otherwise they go to the cloud and the run says why."
      }
      testId="run-on-dialog"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && changed) void submit();
      }}
      footer={
        <>
          <ModalCancel />
          <button type="submit" disabled={busy || !changed} className={buttonClass("primary", "md")} data-testid="run-on-save">
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-fg">Run on</span>
          <RunOnSelect
            kind="voyage"
            repo={repo}
            value={value as never}
            label={forItems ? items![0].run_on_label : v.settings.run_on_label}
            defaultWords={forItems ? `The voyage's choice (${voyageRunOnWords(v.settings)})` : "The team's default"}
            defaultIsTeam={!forItems}
            onPick={(x) => setValue(x)}
            testId="voyage-run-on"
          />
          {value && (
            <button type="button" onClick={() => setValue(null)} className={`rounded text-xs text-fg-muted underline underline-offset-4 hover:text-fg ${focusRing}`} data-testid="run-on-clear">
              {forItems ? "Use the voyage's choice" : "Use the team's default"}
            </button>
          )}
        </div>
        <HandoverNote preview={preview} moveNow={moveNow} onMoveNow={setMoveNow} />
        {error && <p className="text-sm text-bad" role="alert" data-testid="run-on-error">{error}</p>}
      </div>
    </Modal>
  );
}
