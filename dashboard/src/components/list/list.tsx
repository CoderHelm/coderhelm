"use client";

import Link from "next/link";
import { useId, useState, type HTMLAttributes, type ReactNode, type Ref } from "react";
import { ChevronRightIcon } from "../icons";
import { Skeleton } from "../skeleton";
import { focusRing, secondaryButton } from "../ui";
import { GROUP_TONE, StatusDot, type StatusGroup, type StatusLook, type Tone } from "./status";
import { Time } from "./time";
import { Menu, type MenuAction } from "../menu";
import { EmptyState } from "../empty-state";
import { Problem } from "../problem";

// The one list look: divided rows in one box (never a stack of bordered
// cards), the same density everywhere. A row is a status dot, a title, a meta
// line, and chips with the time on the right; details open under the row.

/** The box the rows sit in. */
export function List({
  children,
  label,
  className = "",
  listProps,
  listRef,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
  /** More attributes on the <ul>: a windowed list's spacing, an id the keyboard moves through. */
  listProps?: HTMLAttributes<HTMLUListElement> & Record<`data-${string}`, string>;
  listRef?: Ref<HTMLUListElement>;
}) {
  return (
    <ul
      {...listProps}
      ref={listRef}
      aria-label={label}
      className={`divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface ${className}`}
    >
      {children}
    </ul>
  );
}

/** A row's checkbox, for lists that act on several rows at once. */
export interface RowSelect {
  checked: boolean;
  /** `range`: shift was held, so select every row from the last one clicked to this one. */
  onChange: (checked: boolean, range: boolean) => void;
  /** Spoken name, e.g. "Select Fix the login page". */
  label: string;
  disabled?: boolean;
  /** Hover text, e.g. why it can't be picked. */
  title?: string;
}

export interface ListRowProps {
  /** A checkbox before the status dot. */
  select?: RowSelect;
  /** The status dot at the start of the row. */
  status?: StatusLook | { tone: Tone; live?: boolean };
  /** Something else at the start instead of a dot (an icon, an avatar). */
  leading?: ReactNode;
  title: ReactNode;
  /** In-app link for the title. */
  href?: string;
  /** External link for the title (opens in a new tab). */
  externalHref?: string;
  /** Hover text for a cut title. */
  titleText?: string;
  /** Bits of the meta line, joined with " · ". Falsy bits are skipped. */
  meta?: ReactNode[];
  /** A third line in the status colour ("Waiting for 1 approval"). */
  summary?: ReactNode;
  summaryTone?: Tone;
  /** Chips, a status word, switches: right-aligned beside the title on wide screens. */
  chips?: ReactNode;
  /** Shown last on the right. */
  time?: string | null;
  /** The row's one visible action, after the chips. */
  actions?: ReactNode;
  /** The rest of the row's actions, in a "⋯" menu at the end. */
  menu?: MenuAction[];
  /** Spoken name of the row's menu button, e.g. "Actions for web #42". */
  menuLabel?: string;
  /** Extra reading that opens under the row. */
  details?: ReactNode;
  /** The button that opens the details, e.g. "3 reviews". Default "Details". */
  detailsLabel?: string;
  /** Spoken name of that button, e.g. "details of your-team/web #42". */
  detailsFor?: string;
  /** Controlled open state; leave both unset for the row to keep its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  /** Dimmed (an older attempt, something switched off). */
  quiet?: boolean;
  testId?: string;
  /** Extra classes on the row, e.g. a one-off highlight for a row that just arrived. */
  className?: string;
  /** Extra data-* for tests, e.g. { status: "running" }. */
  data?: Record<string, string>;
  /**
   * More attributes on the row's <li>: its spoken sentence (`aria-label`),
   * its place in a windowed list (`aria-posinset`, `aria-setsize`), a
   * `tabIndex` and key handlers for a list the keyboard moves through.
   */
  rowProps?: HTMLAttributes<HTMLLIElement>;
  rowRef?: Ref<HTMLLIElement>;
  /** False: the chips, time and actions show from `sm:` up only, so a phone row stays short. */
  chipsOnPhone?: boolean;
  /** False: the meta line shows from `sm:` up only. */
  metaOnPhone?: boolean;
  /** A short line above the title (a state and where it is). */
  eyebrow?: ReactNode;
  /** The title stays on one line, cut with an ellipsis, on every screen. */
  oneLineTitle?: boolean;
  /** The summary sits right under the title, above the meta line (it is the row's point). */
  summaryFirst?: boolean;
  /** False: the summary is never cut; it wraps as far as it needs. */
  summaryClamp?: boolean;
  children?: ReactNode;
}

export function ListRow({
  select,
  status,
  leading,
  title,
  href,
  externalHref,
  titleText,
  meta,
  summary,
  summaryTone,
  chips,
  time,
  actions,
  menu,
  menuLabel,
  details,
  detailsLabel = "Details",
  detailsFor,
  open: openProp,
  onOpenChange,
  defaultOpen = false,
  quiet = false,
  testId,
  className = "",
  data,
  rowProps,
  rowRef,
  chipsOnPhone = true,
  metaOnPhone = true,
  eyebrow,
  oneLineTitle = false,
  summaryFirst = false,
  summaryClamp = true,
  children,
}: ListRowProps) {
  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  const open = openProp ?? ownOpen;
  const setOpen = (v: boolean) => {
    if (openProp === undefined) setOwnOpen(v);
    onOpenChange?.(v);
  };
  const panelId = useId();
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  const menuItems = (menu ?? []).filter(Boolean);
  const metaBits = (meta ?? []).filter((m) => m !== null && m !== undefined && m !== false && m !== "");
  // Beside a row's "⋯" button the title link keeps the 24px a target needs
  // (WCAG 2.5.8), whatever the font makes of a line.
  const titleClass = `relative block ${oneLineTitle ? "truncate" : "line-clamp-2 sm:truncate"} ${menuItems.length > 0 ? "min-h-6" : ""} rounded text-sm font-medium ${
    quiet ? "text-fg-muted" : "text-fg"
  } ${href || externalHref ? "hover:underline" : ""} ${focusRing}`;

  const summaryLine = summary ? (
    <p className={`mt-1 ${summaryClamp ? "line-clamp-2" : "[overflow-wrap:anywhere]"} text-xs ${summaryTone ? toneText(summaryTone) : "text-fg-muted"}`}>{summary}</p>
  ) : null;

  return (
    <li
      {...rowProps}
      ref={rowRef}
      className={`px-4 py-3 ${select?.checked ? "bg-hover" : ""} ${className}`}
      data-testid={testId}
      data-selected={select ? String(select.checked) : undefined}
      {...dataAttrs}
    >
      <div className="flex gap-3">
        {select && (
          <input
            type="checkbox"
            checked={select.checked}
            disabled={select.disabled}
            title={select.title}
            aria-label={select.label}
            // Click, not change: only the click knows whether shift was held.
            onClick={(e) => select.onChange(e.currentTarget.checked, e.shiftKey)}
            onChange={() => {}}
            className={`mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-fg disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
          />
        )}
        {leading ? (
          <span className="mt-0.5 shrink-0">{leading}</span>
        ) : status ? (
          <StatusDot tone={status.tone} live={status.live} className="mt-1.5" />
        ) : null}
        <div className="min-w-0 flex-1 sm:flex sm:items-start sm:gap-4">
          <div className="min-w-0 flex-1">
            {eyebrow && <div className="mb-0.5 flex min-w-0 items-center gap-2 text-xs text-fg-muted">{eyebrow}</div>}
            {href ? (
              <Link href={href} className={titleClass} title={titleText}>
                {title}
              </Link>
            ) : externalHref ? (
              <a href={externalHref} target="_blank" rel="noreferrer" className={titleClass} title={titleText}>
                {title}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              <span className={titleClass} title={titleText}>
                {title}
              </span>
            )}
            {summaryFirst && summaryLine}
            {metaBits.length > 0 && (
              // The dot rides at the end of the bit before it, so a wrapped
              // line never starts with a stray separator.
              <p className={`mt-0.5 min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-fg-muted ${metaOnPhone ? "flex" : "hidden sm:flex"}`}>
                {metaBits.map((m, i) => (
                  <span key={i} className="min-w-0 [overflow-wrap:anywhere]">
                    <span>{m}</span>
                    {i < metaBits.length - 1 && (
                      <span aria-hidden="true" className="ml-1.5 text-fg-subtle">
                        ·
                      </span>
                    )}
                  </span>
                ))}
              </p>
            )}
            {!summaryFirst && summaryLine}
            {children}
          </div>
          {(chips || time || actions || details || menuItems.length > 0) && (
            <div
              className={`mt-2 min-w-0 flex-wrap items-center gap-x-3 gap-y-2 sm:mt-0 sm:flex sm:max-w-[50%] sm:shrink-0 sm:justify-end ${chipsOnPhone ? "flex" : "hidden"}`}
            >
              {chips}
              {time && <Time iso={time} className="text-xs text-fg-muted" />}
              {actions}
              {details && (
                <button
                  type="button"
                  onClick={() => setOpen(!open)}
                  aria-expanded={open}
                  aria-controls={panelId}
                  aria-label={detailsFor ? `${open ? "Hide" : "Show"} ${detailsFor}` : undefined}
                  className={`inline-flex min-h-7 items-center gap-1 rounded-md px-1.5 text-xs text-fg-muted hover:bg-control hover:text-fg ${focusRing}`}
                >
                  {detailsLabel}
                  <span aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}>
                    <ChevronRightIcon />
                  </span>
                </button>
              )}
              {menuItems.length > 0 && <MoreMenu compact items={menuItems} buttonLabel={menuLabel ?? "More actions"} />}
            </div>
          )}
        </div>
      </div>
      {details && open && (
        <div id={panelId} className="mt-3 ml-5 flex min-w-0 flex-col gap-3 border-l border-line pl-4 text-xs text-fg-muted">
          {details}
        </div>
      )}
    </li>
  );
}

/** A labelled block of details inside an open row. */
export function DetailBlock({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 font-medium text-fg-secondary">{title}</p>
      <div className="text-fg-muted">{children}</div>
    </div>
  );
}

function toneText(tone: Tone): string {
  return {
    live: "text-info",
    queued: "text-info",
    waiting: "text-warn",
    attention: "text-severe",
    success: "text-good",
    merged: "text-done",
    danger: "text-bad",
    info: "text-accent",
    neutral: "text-fg-secondary",
    muted: "text-fg-muted",
  }[tone];
}

/** A group of rows under a small header with its count: "Waiting 3". */
export function ListSection({
  id,
  title,
  count,
  group,
  tone,
  live,
  description,
  actions,
  level = 2,
  children,
}: {
  id: string;
  title: ReactNode;
  count?: number;
  /** Takes the header dot's colour from the shared status groups. */
  group?: StatusGroup;
  tone?: Tone;
  /** The header dot pulses (something in the group is moving). */
  live?: boolean;
  description?: ReactNode;
  actions?: ReactNode;
  /** Heading level; 3 for groups nested under a page section's h2. */
  level?: 2 | 3;
  children: ReactNode;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  const dotTone = tone ?? (group ? GROUP_TONE[group] : undefined);
  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0" data-testid={`list-section-${id}`}>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <Heading id={`${id}-heading`} className="flex min-w-0 items-center gap-2 text-sm font-semibold text-fg">
            {dotTone && <StatusDot tone={dotTone} live={!!live} className="!h-1.5 !w-1.5" />}
            <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
            {count !== undefined && <span className="font-normal tabular-nums text-fg-muted">{count}</span>}
          </Heading>
          {description && <div className="mt-1 max-w-prose text-sm text-fg-muted">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Rows of grey bars the shape of real rows, while the first page loads. */
export function ListSkeleton({ rows = 5, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div aria-busy="true" data-testid="list-skeleton">
      <p role="status" className="sr-only">
        {label}…
      </p>
      <ul aria-hidden="true" className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {Array.from({ length: rows }).map((_, i) => (
          <li key={i} className="flex gap-3 px-4 py-3">
            <Skeleton className="mt-1.5 h-2 w-2 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5" style={{ width: `${[62, 48, 70, 55, 40][i % 5]}%` }} />
              <Skeleton className="h-2.5 w-40 max-w-full" />
            </div>
            <Skeleton className="hidden h-3 w-16 sm:block" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Nothing to list. `onClear` says it is the filters that hide everything,
 * and offers to clear them. The shared EmptyState: a solid card, no dashes.
 */
export function ListEmpty({
  title,
  children,
  action,
  onClear,
  icon,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  /** Set when filters hide every row: shows "Clear filters". */
  onClear?: () => void;
  icon?: ReactNode;
}) {
  return (
    <EmptyState title={title} action={action} onClear={onClear} icon={icon} testId="list-empty">
      {children}
    </EmptyState>
  );
}

/** The list could not be read: a plain headline, what to do, and the raw error folded away. */
export function ListError({
  title,
  children,
  onRetry,
  details,
}: {
  title: ReactNode;
  children?: ReactNode;
  onRetry?: () => void;
  details?: string | null;
}) {
  return (
    <Problem title={title} onRetry={onRetry} details={details} testId="list-error">
      {children ?? "Check your connection and try again."}
    </Problem>
  );
}

export type { MenuAction } from "../menu";

/**
 * A small "More" button with a menu: the home for rarely used actions
 * ("Review a PR…", "Write notes for a tag…") so they don't take the page's
 * best space.
 */
export function MoreMenu({
  label = "More",
  items,
  compact = false,
  buttonLabel,
}: {
  label?: string;
  items: MenuAction[];
  /** A small "⋯" button instead of the labelled one: a row's overflow menu. */
  compact?: boolean;
  /** Spoken name of the button, e.g. "Actions for this memory". Defaults to `label`. */
  buttonLabel?: string;
}) {
  return (
    <Menu
      label={label}
      items={items}
      trigger={
        <button
          type="button"
          aria-label={buttonLabel}
          className={
            compact
              ? `inline-flex h-8 w-8 items-center justify-center rounded-md text-fg-muted hover:bg-control hover:text-fg ${focusRing}`
              : `${secondaryButton} gap-1.5`
          }
        >
          {compact ? (
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="5" cy="12" r="1.75" />
              <circle cx="12" cy="12" r="1.75" />
              <circle cx="19" cy="12" r="1.75" />
            </svg>
          ) : (
            <>
              {label}
              <svg aria-hidden="true" className="h-3.5 w-3.5 text-fg-subtle" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </>
          )}
        </button>
      }
    />
  );
}
