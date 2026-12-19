"use client";

import { type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AlertCircleIcon, InfoIcon, WarningIcon, XIcon } from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { buttonClass, focusRing } from "./ui";
import { shownNotices, stackLabel, stackToggleWords } from "@/lib/notice-words";

export type NoticeTone = "error" | "urgent" | "warning" | "info";

/** One notice at the top of the app: what happened, more on it, and what to do. */
export type Notice = {
  id: string;
  type: NoticeTone;
  title: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
  dismissible: boolean;
  testId: string;
};

const LOOK: Record<NoticeTone, { box: string; icon: ReactNode; iconClass: string }> = {
  error: { box: "border-bad-line bg-bad-soft", icon: <AlertCircleIcon />, iconClass: "text-bad" },
  // A token limit at 95%: louder than a warning, short of a reached limit.
  urgent: { box: "border-severe-line bg-severe-soft", icon: <WarningIcon />, iconClass: "text-severe" },
  warning: { box: "border-warn-line bg-warn-soft", icon: <WarningIcon />, iconClass: "text-warn" },
  info: { box: "border-accent-line bg-accent-soft", icon: <InfoIcon />, iconClass: "text-accent" },
};

/**
 * The notices above every page, most urgent first. Folded, the first one
 * shows and a "2 more notices" button opens the rest in place, each with its
 * own actions and its own X; "Show fewer" folds them again. Dismissing one
 * brings up the next and the count follows. The title always shows whole;
 * folded, the detail keeps to a line (two on a phone) so a page never starts
 * half a screen down, and "Show details" appears only when some is cut off.
 */
export function NoticeStack({ items, onDismiss }: { items: Notice[]; onDismiss: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const stackRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const { shown, waiting, canOpen } = shownNotices(items, open);
  // One left: nothing to open; a later second notice starts folded.
  useEffect(() => {
    if (!canOpen && open) setOpen(false);
  }, [canOpen, open]);
  const first = items[0];
  if (!first) return null;

  const dismiss = (id: string) => {
    onDismiss(id);
    // Keyboard focus stays in the stack (on the next notice), not lost to <body>.
    if (items.length > 1) requestAnimationFrame(() => stackRef.current?.focus());
  };
  const toggle = canOpen ? (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={listId}
      onClick={() => setOpen((o) => !o)}
      className={buttonClass("secondary", "sm")}
      data-testid="notice-stack-toggle"
    >
      {stackToggleWords(waiting, open)}
    </button>
  ) : null;

  return (
    <div
      ref={stackRef}
      tabIndex={-1}
      role="region"
      aria-label={stackLabel(items.length)}
      data-testid="notice-stack"
      data-count={items.length}
      className="outline-none"
    >
      <div id={listId}>
        {shown.map((n, i) => (
          <NoticeRow key={n.id} notice={n} extra={i === 0 ? toggle : null} onDismiss={dismiss} announce={i === 0} />
        ))}
      </div>
    </div>
  );
}

/** Whether a clamped block has more than it shows: measured after each render and as it resizes. */
function useCut(ref: React.RefObject<HTMLElement | null>): boolean {
  const [cut, setCut] = useState(false);
  // The clamp is on each line of text inside, so each is measured.
  const measure = useCallback(() => {
    const el = ref.current;
    if (el) setCut([...el.querySelectorAll("p")].some((p) => p.scrollHeight > p.clientHeight + 1));
  }, [ref]);
  useLayoutEffect(measure);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, measure]);
  return cut;
}

function NoticeRow({ notice, extra, onDismiss, announce }: { notice: Notice; extra: ReactNode; onDismiss: (id: string) => void; announce: boolean }) {
  const [full, setFull] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);
  const textId = useId();
  const look = LOOK[notice.type];
  // Measured folded; once open it stays offered so it can fold again.
  const cut = useCut(textRef);
  const offerDetails = full || cut;
  // The title is the news and always shows whole; folded, the detail keeps
  // to two lines on a phone and one above, and Show details opens it.
  const clamp = full ? "" : "line-clamp-2 md:line-clamp-1";
  return (
    <div
      role={announce ? (notice.type === "error" ? "alert" : "status") : undefined}
      data-testid={notice.testId}
      data-notice-id={notice.id}
      className={`border-b px-4 py-2.5 md:px-8 ${look.box}`}
    >
      <div className="mx-auto flex max-w-6xl min-w-0 items-start gap-3">
        <span aria-hidden="true" className={`mt-0.5 shrink-0 ${look.iconClass}`}>
          {look.icon}
        </span>
        {/* Text and buttons side by side only where both fit (lg:); narrower, the
            buttons go under the text rather than squeezing it to a sliver. */}
        <div className="flex min-w-0 flex-1 flex-col gap-2 lg:flex-row lg:items-center lg:gap-3">
          <div ref={textRef} id={textId} className="min-w-0 flex-1">
            <p className="text-sm font-medium text-fg-strong break-words">{notice.title}</p>
            {notice.detail && <p className={`mt-0.5 text-sm text-fg-secondary break-words ${clamp}`}>{notice.detail}</p>}
          </div>
          {/* The actions wrap onto their own line rather than being cut off. */}
          <div className="flex flex-wrap items-center gap-2" data-testid="notice-actions">
            {offerDetails && (
              <button
                type="button"
                aria-expanded={full}
                aria-controls={textId}
                onClick={() => setFull((o) => !o)}
                className={buttonClass("ghost", "sm")}
                data-testid="notice-details"
              >
                {full ? "Hide details" : "Show details"}
              </button>
            )}
            {notice.action}
            {extra}
          </div>
        </div>
        {notice.dismissible && (
          <button
            type="button"
            aria-label="Dismiss this message"
            title="Dismiss this message"
            onClick={() => onDismiss(notice.id)}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-secondary hover:bg-control hover:text-fg-strong max-md:h-11 max-md:w-11 ${focusRing}`}
          >
            <XIcon />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * A word with a one-line explanation behind it: "cached reads" opens a small
 * panel saying what they are. A real button, so a keyboard and a screen
 * reader reach it; the line is also its hover title.
 */
export function TermHint({ term, hint, testId }: { term: string; hint?: string; testId?: string }) {
  if (!hint) return <>{term}</>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={hint}
          aria-label={`${term}: what this means`}
          // A phone holds every button to 44px; the negative margin keeps that
          // hit area without pushing the lines of text around it apart.
          className={`inline-flex cursor-help items-center rounded align-baseline underline decoration-dotted underline-offset-4 max-md:-my-2.5 ${focusRing}`}
          data-testid={testId}
        >
          {term}
        </button>
      </PopoverTrigger>
      <PopoverContent className="max-w-72 p-3 text-xs leading-relaxed" data-testid={testId ? `${testId}-text` : undefined}>
        {hint}
      </PopoverContent>
    </Popover>
  );
}
