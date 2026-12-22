"use client";

// The bell in the top bar: every notification CoderHelm sent you about your
// runs, on your machine or in the cloud, newest first, with the unread count
// on the bell. It is
// the one place they always land, whatever reached your computer, phone or
// email (the server keeps a line for each moment before it looks at the
// channels), so nothing depends on an OS permission or a machine being on.
// A line opens the same signed-in page the notification opens.
//
// Read every minute while the tab is in front, when the window comes back
// into focus, and when the page changes (at most every 30 seconds). Hidden
// when the server has no inbox, and when the team doesn't run tickets on
// people's machines and no run told you anything yet.

import { inboxVerdict } from "@/hooks/use-machine-status";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellIcon, GearIcon } from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { buttonClass, focusRing } from "./ui";
import { localApi, type Inbox, type InboxItem } from "@/lib/local-runs";
import { isHere } from "@/lib/presence";
import { relativeTime } from "@/lib/team";

const EVERY_MS = 60_000;
const ON_PAGE_CHANGE_MS = 30_000;

/** "3" up to 9, then "9+": the bell is small. */
export function bellCount(n: number): string {
  return n > 9 ? "9+" : String(n);
}

/** What the bell's button says to a screen reader. */
export function bellLabel(unread: number): string {
  if (unread <= 0) return "Notifications";
  return `Notifications, ${unread} unread`;
}

export function NotificationsBell() {
  const pathname = usePathname();
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [open, setOpen] = useState(false);
  const [marking, setMarking] = useState(false);
  const last = useRef(0);

  const load = useCallback(() => {
    last.current = Date.now();
    // While someone uses CoderHelm, what waits to be emailed to them isn't needed.
    localApi.inbox(isHere()).then(
      (i) => {
        setInbox(i);
        // The menu's "Your Mac" reads the person's answer from here, on every page.
        inboxVerdict(i?.verdict);
      },
      () => {},
    );
  }, []);

  // On mount, every minute while the tab is in front, and on focus.
  useEffect(() => {
    load();
    const tick = () => {
      if (document.visibilityState === "visible") load();
    };
    const t = window.setInterval(tick, EVERY_MS);
    const onFocus = () => {
      if (Date.now() - last.current > 5_000) load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  // A page change reads again, at most every 30 seconds.
  useEffect(() => {
    if (last.current && Date.now() - last.current > ON_PAGE_CHANGE_MS) load();
  }, [pathname, load]);

  // Fresh lines when the panel opens.
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  if (!inbox || (!inbox.on && inbox.items.length === 0)) return null;

  const markRead = async (ids: string[]) => {
    const before = inbox;
    // At once on screen; the server's answer replaces it.
    setInbox({
      ...inbox,
      items: inbox.items.map((i) => (ids.length === 0 || ids.includes(i.id) ? { ...i, read: true } : i)),
      unread: ids.length === 0 ? 0 : Math.max(0, inbox.unread - inbox.items.filter((i) => ids.includes(i.id) && !i.read).length),
    });
    try {
      setInbox(await localApi.inboxRead(ids));
    } catch {
      setInbox(before);
    }
  };

  const markAll = async () => {
    setMarking(true);
    await markRead([]);
    setMarking(false);
  };

  const unread = inbox.unread;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={bellLabel(unread)}
          data-testid="notifications-bell"
          className={`relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-control text-fg-secondary hover:bg-control-hover hover:text-fg md:h-9 md:w-9 md:border-transparent md:bg-transparent md:hover:bg-hover ${
            open ? "text-fg md:bg-hover" : ""
          } ${focusRing}`}
        >
          <span className="scale-125" aria-hidden="true">
            <BellIcon />
          </span>
          {unread > 0 && (
            <span
              aria-hidden="true"
              data-testid="notifications-count"
              className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-canvas bg-accent-solid px-1 text-xs font-semibold leading-none text-fg-strong text-numeric"
            >
              {bellCount(unread)}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        aria-label="Notifications"
        data-testid="notifications-panel"
        className="flex w-96 max-w-[calc(100vw-1rem)] flex-col overflow-hidden"
      >
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h2 className="text-sm font-semibold text-fg-strong">
            Notifications
            {unread > 0 && <span className="ml-2 font-normal text-fg-muted text-numeric">{unread} unread</span>}
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            {unread > 0 && (
              <button type="button" className={buttonClass("ghost", "sm")} disabled={marking} onClick={() => void markAll()}>
                Mark all read
              </button>
            )}
            <Link
              href="/settings/notifications"
              onClick={() => setOpen(false)}
              aria-label="Notification settings"
              title="Notification settings"
              data-testid="notifications-settings-gear"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-fg-muted hover:bg-hover hover:text-fg max-md:h-11 max-md:w-11 [&_svg]:h-4 [&_svg]:w-4 ${focusRing}`}
            >
              <GearIcon />
            </Link>
          </div>
        </div>
        {inbox.items.length === 0 ? (
          <div className="px-4 py-8 text-center" data-testid="notifications-empty">
            <p className="text-sm font-medium text-fg">No notifications yet</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-fg-muted">
              When a run needs you, has a pull request ready or stops, it shows here.
            </p>
          </div>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto" data-testid="notifications-list">
            {inbox.items.map((it) => (
              <Line key={it.id} item={it} onOpen={() => {
                setOpen(false);
                if (!it.read) void markRead([it.id]);
              }} />
            ))}
          </ul>
        )}
        <div className="border-t border-line px-4 py-2.5">
          <Link
            href="/settings/notifications"
            onClick={() => setOpen(false)}
            className={`rounded text-sm text-fg-secondary hover:text-fg ${focusRing}`}
          >
            Notification settings
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Line({ item, onOpen }: { item: InboxItem; onOpen: () => void }) {
  return (
    <li>
      <Link
        href={item.link || "/"}
        onClick={onOpen}
        data-testid="notification-line"
        data-unread={item.read ? undefined : ""}
        className={`flex gap-3 px-4 py-3 hover:bg-hover ${focusRing} focus-visible:-outline-offset-2`}
      >
        <span aria-hidden="true" className={`mt-2 h-2 w-2 shrink-0 rounded-full ${item.read ? "bg-transparent" : "bg-accent-solid"}`} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className={`min-w-0 truncate text-sm ${item.read ? "text-fg-secondary" : "font-medium text-fg-strong"}`}>{item.title}</span>
            <time dateTime={item.at} className="shrink-0 text-xs text-fg-muted">
              {relativeTime(item.at) ?? ""}
            </time>
          </span>
          <span className="mt-0.5 block text-xs text-fg-muted">{item.body}</span>
          {!item.read && <span className="sr-only">Unread.</span>}
        </span>
      </Link>
    </li>
  );
}
