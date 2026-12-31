"use client";

import Link from "next/link";
import { useKept } from "@/lib/kept";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Page, PageHeader } from "@/components/page";
import { Tabs } from "@/components/tabs";
import { Callout } from "@/components/callout";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { PauseIcon, PlayIcon } from "@/components/icons";
import { buttonClass, secondaryButton } from "@/components/ui";
import { errorStatus } from "@/lib/api";
import { tokenCount } from "@/lib/token-count";
import { runButtons } from "@/lib/voyage-page";
import { voyagesApi, type EditOp, type EpicSync, type NeedsYou, type QuestionOption, type Settings, type Tracker, type Voyage } from "@/lib/voyages";
import { HealthPill, Pill } from "../parts";
import { MadeFromPlanLine } from "../from-plan";
import { ForecastCard, NeedsYouSection, PlanSection, Rail, SinceYesterday } from "./overview";
import { ItemPanel } from "./item-panel";
import { PeopleTab } from "./people";
import { ScopeReview, type ScopeChoice } from "./scope-review";
import { RiskList } from "../risks";
import { SectionHeading, cardClass } from "@/components/page";
import { SettingsTab } from "./settings-tab";
import { EpicSyncCard } from "./epic-sync";
import { DecisionsTab, ItemsTab, OrderTab, SpecTab } from "./tabs";
import { MoreMenu } from "@/components/list";
import { VoyageHands, voyageRowMenu, type HandsWhat } from "../voyage-menu";
import { voyageRunOnWords } from "@/lib/voyage-hands";
import { onDay, voyagePageHref } from "./words";

// The voyage page (screen 09): where it stands in five seconds (the forecast
// and its range, the state bar, what's most likely to slip), what needs a
// person with one-click ways on, who is working what now and next, what
// changed since yesterday, and the milestones with their items. The rail
// says who's on it, how it runs, the scope, the tracker and the decisions.
// On a phone (screen 13) the forecast, what needs you, since yesterday and
// what's not merged yet, in that order.

const TABS = ["overview", "items", "people", "order", "decisions", "spec", "settings"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { overview: "Overview", items: "Items", people: "People", order: "Order", decisions: "Decisions", spec: "Spec", settings: "Settings" };

export default function VoyagePage() {
  return (
    <Suspense fallback={<Loading />}>
      <VoyageDetail />
    </Suspense>
  );
}

function Loading() {
  return (
    <Page>
      <div className="space-y-3" aria-busy="true" aria-label="Loading the voyage">
        <Skeleton className="h-7 w-full max-w-md" />
        <Skeleton className="h-4 w-full max-w-lg" />
        <Skeleton className="mt-6 h-56 w-full" />
      </div>
    </Page>
  );
}

function VoyageDetail() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id") ?? "";
  const tabParam = params.get("tab") as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : "overview";
  const itemId = params.get("item");
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [v, setV] = useKept<Voyage | null>(`voyage:${id}`, null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [undone, setUndone] = useState<string[] | null>(null);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [hands, setHands] = useState<HandsWhat | null>(null);

  const load = useCallback(() => {
    if (!id) return;
    voyagesApi
      .getVoyage(id)
      .then((r) => {
        setV(r);
        setError(null);
      })
      .catch((e: Error) => setError({ status: errorStatus(e), message: e.message || "The voyage didn’t load." }));
  }, [id]);
  useEffect(load, [load]);
  // While items run, the page reads the voyage again now and then (only
  // while the tab is in view), so states, lanes and the forecast move on.
  const live = v ? ["running", "creating", "reading", "over_budget"].includes(v.state) : false;
  useEffect(() => {
    if (!live || !id) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      voyagesApi
        .getVoyage(id)
        .then((r) => setV(r))
        .catch(() => {});
    }, 30_000);
    return () => clearInterval(t);
  }, [live, id]);

  if (!id || error?.status === 404) {
    return (
      <Page>
        <PageHeader title="Voyage not found" lead="It may have been deleted, or the link is missing its id." />
        <div className="mt-6">
          <Link href="/voyages" className={secondaryButton}>
            All voyages
          </Link>
        </div>
      </Page>
    );
  }
  if (error && !v) {
    return (
      <Page>
        <PageHeader title="Voyage" />
        <div className="mt-6">
          <Callout variant="error" title="The voyage didn’t load" actions={<button type="button" className={buttonClass("secondary", "sm")} onClick={load}>Try again</button>}>
            {error.message}
          </Callout>
        </div>
      </Page>
    );
  }
  if (!v) return <Loading />;

  /** Runs one change and takes the voyage it returns. */
  const run = async (key: string, call: () => Promise<Voyage>, done?: string): Promise<boolean> => {
    setBusy(key);
    try {
      setV(await call());
      if (done) toast(done);
      return true;
    } catch (e) {
      toast((e as Error).message || "That didn’t work. Try again.", "error");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const answer = (need: NeedsYou, option: QuestionOption | null, text?: string) =>
    run(`${need.item_id}:${option?.id ?? "text"}`, () => voyagesApi.answerVoyageQuestion(v.id, { question_id: need.question_id ?? "", option: option?.id ?? null, text: text ?? null }), `Answered: ${option?.label ?? "in words"}. ${need.item_key} can go on.`);
  const act = (need: NeedsYou, action: QuestionOption) =>
    run(`${need.item_id}:${action.id}`, () => voyagesApi.actOnVoyageItem(v.id, need.item_id, { choice: action.id }), `${action.label}: done for ${need.item_key}.`);
  const actOnItem = (item: string, action: QuestionOption) => {
    const key = v.items?.find((i) => i.id === item)?.key ?? "the item";
    return run(`${item}:${action.id}`, () => voyagesApi.actOnVoyageItem(v.id, item, { choice: action.id }), `${action.label}: done for ${key}.`);
  };
  const decideScope = async (ids: string[], choice: ScopeChoice): Promise<boolean> => {
    setBusy("scope");
    try {
      let last = v;
      for (const item of ids) last = await voyagesApi.actOnVoyageItem(v.id, item, { choice });
      setV(last);
      const n = ids.length;
      toast(choice === "accept_scope" ? `Added ${n === 1 ? "1 item" : `${n} items`}. ${n === 1 ? "It starts" : "They start"} when the order allows.` : `Left out ${n === 1 ? "1 item" : `${n} items`}. It’s in the decisions log.`);
      return true;
    } catch (e) {
      toast((e as Error).message || "That didn’t work. Try again.", "error");
      load();
      return false;
    } finally {
      setBusy(null);
    }
  };
  const editBreakdown = async (ops: EditOp[]): Promise<boolean> => {
    setBusy("edit");
    try {
      const r = await voyagesApi.editVoyageBreakdown(v.id, { ops });
      setV(r.voyage);
      if (r.refused.length) {
        toast(r.refused.join(" "), "error");
        return false;
      }
      if (r.notes.length) toast(r.notes.join(" "));
      return true;
    } catch (e) {
      toast((e as Error).message || "That didn’t work. Try again.", "error");
      return false;
    } finally {
      setBusy(null);
    }
  };
  const saveSettings = (next: Settings, what: string) => run("settings", () => voyagesApi.updateVoyageSettings(v.id, next), `Saved: ${what}.`);
  // On a phone the rail is hidden: the Jira card shows there only when it
  // needs someone (a clash, a read that fails, one-way).
  const phoneSync =
    !!v.settings.tracker?.jira_epic && !!v.sync?.mode && v.sync.status !== "off" && ((v.sync.conflicts ?? []).length > 0 || v.sync.status === "failing" || v.sync.mode === "one_way");
  const syncEpic = (body: EpicSync, done: string) => run("epic", () => voyagesApi.syncVoyageEpic(v.id, body), done);
  const switchTracker = (t: Tracker) => run("tracker", () => voyagesApi.switchVoyageTracker(v.id, { tracker: t }), "Saved. Nothing was deleted.");

  const paused = v.state === "paused";
  const finished = ["done", "archived", "abandoned"].includes(v.state);
  const editor = !!v.can?.includes("edit");
  const buttons = runButtons(v.state, !!v.settings.auto_run, !!v.sync?.epic_closed);
  const open = (v.items ?? []).filter((i) => !["merged", "dropped", "draft"].includes(i.state ?? "")).length;
  const startVoyage = async () => {
    const ok = await confirm({
      title: "Start this voyage?",
      message: `${open === 1 ? "1 open item runs" : `${open} open items run`} in order, ${v.settings.auto_run ? "on their own as the order allows" : "one at a time as someone presses Start next"}. Items someone works on in Jira wait for them.`,
      confirmLabel: "Start",
    });
    if (ok) await run("start", () => voyagesApi.startVoyage(v.id, { note: null }), "Started. Items run in order.");
  };
  const startNext = () => run("start-next", () => voyagesApi.startNextVoyageItem(v.id, { note: null }), "Asked for the next item. It starts in a moment.");
  const pause = async () => {
    if (paused) {
      await run("pause", () => voyagesApi.resumeVoyage(v.id, { note: null }), "Resumed. Items start again as their rules are met.");
    } else {
      await run("pause", () => voyagesApi.pauseVoyage(v.id, { note: null }), "Paused. Running items finish their round; nothing new starts.");
    }
  };
  const archive = async () => {
    const ok = await confirm({ title: "Archive this voyage?", message: "It leaves the list. History, decisions and ticket links are kept, and you can open it from Archived.", confirmLabel: "Archive" });
    if (ok) await run("archive", () => voyagesApi.archiveVoyage(v.id, { note: null }), "Archived. Everything is kept.");
  };
  const abandon = async () => {
    const ok = await confirm({
      title: "Abandon this voyage?",
      message: "Running items stop at their next checkpoint, open pull requests close and their branches are deleted. Merged code stays, and tickets get a comment.",
      confirmLabel: "Abandon",
      destructive: true,
    });
    if (!ok) return;
    setBusy("abandon");
    try {
      const r = await voyagesApi.abandonVoyage(v.id, { note: null });
      setV(r.voyage);
      setUndone(r.summary);
    } catch (e) {
      toast((e as Error).message || "That didn’t work. Try again.", "error");
    } finally {
      setBusy(null);
    }
  };

  const tracker = v.settings.tracker;
  const epic = tracker?.jira && v.sync?.parent_key;
  // Only the parts this voyage has: one brought in from a Jira epic has no
  // repos or owner until someone sets them.
  const leadParts: ReactNode[] = [
    (v.repos ?? []).join(", "),
    v.owner_name,
    v.started_at ? `started ${onDay(v.started_at)}` : "",
  ].filter((p) => p !== "");
  if (epic) {
    leadParts.push(
      <>
        Jira epic{" "}
        {v.sync?.parent_url ? (
          <a href={v.sync.parent_url} target="_blank" rel="noreferrer" className="rounded text-accent underline decoration-accent-line underline-offset-4 hover:text-accent-strong">
            {v.sync.parent_key}
          </a>
        ) : (
          v.sync?.parent_key
        )}
      </>,
    );
  }
  if (v.tokens) leadParts.push(`${tokenCount(v.tokens)} so far`);
  if (v.settings.run_on) leadParts.push(`Runs on ${voyageRunOnWords(v.settings)}`);
  const lead = (
    <span data-testid="voyage-lead">
      {v.made_from_plan ? (
        <>
          <MadeFromPlanLine from={v.made_from_plan} />
          <span className="max-sm:hidden"> · </span>
        </>
      ) : null}
      <span className="max-sm:hidden">
        {leadParts.map((p, i) => (
          <span key={i}>
            {i > 0 ? " · " : ""}
            {p}
          </span>
        ))}
      </span>
    </span>
  );

  const actions = (
    <>
      <Link href={`/chat?voyage=${encodeURIComponent(v.id)}&title=${encodeURIComponent(v.title.slice(0, 120))}`} className={secondaryButton} data-testid="ask-chat">
        Ask Chat
      </Link>
      {editor && buttons.startNext && (
        <button type="button" className={secondaryButton} onClick={startNext} disabled={busy !== null} data-testid="start-next">
          Start next
        </button>
      )}
      {editor && (buttons.pause || buttons.resume) && (
        <button type="button" className={secondaryButton} onClick={pause} disabled={busy !== null} data-testid="pause">
          <span className="-ml-0.5 mr-1.5 inline-flex" aria-hidden="true">
            {paused ? <PlayIcon /> : <PauseIcon />}
          </span>
          {paused ? "Resume" : "Pause"}
        </button>
      )}
      {editor && buttons.start && (
        <button type="button" className={buttonClass("primary", "md")} onClick={startVoyage} disabled={busy !== null} data-testid="start-voyage">
          <span className="-ml-0.5 mr-1.5 inline-flex" aria-hidden="true">
            <PlayIcon />
          </span>
          {busy === "start" ? "Starting…" : "Start"}
        </button>
      )}
      {!finished && v.can?.includes("edit") && <MoreMenu label="More" items={voyageRowMenu(v, setHands)} buttonLabel="More: owner, items, Run on" />}
    </>
  );

  const closePanel = () => router.replace(voyagePageHref(v.id, tab), { scroll: false });

  return (
    <Page testId="voyage-page" narrow={tab === "settings"}>
      <PageHeader
        detail
        title={v.title}
        status={v.state === "breakdown" ? <Pill tone="neutral" testId="voyage-health">Not started</Pill> : <HealthPill state={v.state} health={v.health} />}
        lead={tab === "settings" ? "Settings for this voyage. Team limits in Settings still apply." : lead}
        actions={tab === "settings" ? undefined : actions}
      />
      <Tabs label="Voyage views" value={tab} items={TABS.map((t) => ({ value: t, label: TAB_LABEL[t], href: voyagePageHref(v.id, t) }))} />

      {undone && (
        <div className="mt-6">
          <Callout variant="neutral" title="Abandoned. This is what was undone" testId="abandon-summary">
            <ul className="list-disc space-y-0.5 pl-5">
              {undone.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </Callout>
        </div>
      )}
      {v.sync?.epic_closed && ["breakdown", "creating"].includes(v.state) && (
        <div className="mt-6">
          <Callout variant="neutral" title={`The epic ${v.sync.parent_key ?? ""} is closed in Jira`} testId="epic-closed-note">
            Reopen it in Jira to start this voyage, or stop syncing with it in Settings.
          </Callout>
        </div>
      )}
      {paused && (
        <div className="mt-6">
          <Callout
            variant="neutral"
            title="Paused"
            testId="paused-note"
            actions={
              v.can?.includes("edit") ? (
                <button type="button" className={buttonClass("secondary", "sm")} onClick={pause} disabled={busy !== null}>
                  Resume
                </button>
              ) : undefined
            }
          >
            {v.health_note || "Nothing new starts."} Running items finish their round; nothing new starts until it’s resumed.
          </Callout>
        </div>
      )}
      {v.state === "over_budget" && (
        <div className="mt-6">
          <Callout
            variant="warning"
            title="The token budget is reached"
            testId="budget-note"
            actions={
              <Link href={voyagePageHref(v.id, "settings")} className={buttonClass("secondary", "sm")}>
                Raise the budget
              </Link>
            }
          >
            {tokenCount(v.tokens ?? 0)} of {tokenCount(v.settings.token_budget ?? 0)}. Running items finished their round and nothing new starts. {v.owner_name.split(" ")[0]} was told.
          </Callout>
        </div>
      )}

      {tab === "overview" && (
        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]" data-testid="overview">
          <div className="min-w-0">
            <div className="max-md:hidden">
              <ForecastCard v={v} />
            </div>
            <div className="md:hidden">
              <ForecastCard v={v} compact />
            </div>
            <NeedsYouSection v={v} actions={{ answer, act, busy, reviewScope: () => setScopeOpen(true) }} />
            {!!v.risks?.length && (
              <section className={`${cardClass} mt-10 md:hidden`} data-testid="phone-risks" aria-labelledby="phone-risks-h">
                <SectionHeading id="phone-risks-h">Risks</SectionHeading>
                <div className="mt-3">
                  <RiskList v={v} live onEdit={editBreakdown} />
                </div>
              </section>
            )}
            <PlanSection v={v} canEdit={editor && v.state !== "done"} onEdit={editBreakdown} onVoyage={setV} />
            {phoneSync && (
              <div className="md:hidden">
                <EpicSyncCard v={v} act={editor ? syncEpic : undefined} busy={busy} />
              </div>
            )}
            <SinceYesterday v={v} />
          </div>
          <div className="max-md:hidden">
            <Rail v={v} onReviewScope={() => setScopeOpen(true)} onEdit={editBreakdown} onSyncEpic={editor ? syncEpic : undefined} syncBusy={busy} />
          </div>
        </div>
      )}
      {tab === "items" && <ItemsTab v={v} initial={params.get("state")} onVoyage={setV} />}
      {tab === "people" && <PeopleTab v={v} onEdit={editBreakdown} onVoyage={setV} />}
      {tab === "order" && <OrderTab v={v} onEdit={editor && !finished ? editBreakdown : undefined} busy={busy === "edit"} />}
      {tab === "decisions" && <DecisionsTab v={v} />}
      {tab === "spec" && <SpecTab v={v} />}
      {tab === "settings" && <SettingsTab v={v} save={saveSettings} onArchive={archive} onAbandon={abandon} onTracker={switchTracker} onSyncEpic={syncEpic} busy={busy} />}

      <ItemPanel v={v} itemId={itemId} onClose={closePanel} onAct={actOnItem} onEdit={editBreakdown} onVoyage={setV} />
      <ScopeReview v={v} open={scopeOpen} onOpenChange={setScopeOpen} onDecide={decideScope} />
      <VoyageHands voyageId={v.id} voyage={v} what={hands} onClose={() => setHands(null)} onVoyage={setV} />
    </Page>
  );
}
