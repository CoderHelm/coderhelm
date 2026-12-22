"use client";

// Notifications for your runs, on your machine or in the cloud: where they
// reach you (one row per channel, with one status and one action), which
// moments go where, quiet hours in your time zone, and the daily digest.
// Email is offered only for what needs the person: the server sends it when
// they haven't seen it, at most twice a day. Shown when the server
// answers. A notification never approves anything; every one opens the
// signed-in page.
//
// The channels are what the server sends: "Desktop app" is the CoderHelm app
// on a connected machine (a kept notice it shows), "Browser and phone" is Web
// Push to every browser or phone where the person turned it on (offered when
// the install can send it), and email. Slack messages are not sent, so they
// are not offered. The browser's permission prompt shows only after a click
// on "Turn on in this browser", never when the page opens.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Select } from "@/components/select";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { localApi, type Channel, type ChannelHealth, type LocalNotify, type MacOff, type Moment, type TestStatus } from "@/lib/local-runs";
import { browserName, deviceLabel, dismissedSteps, macAllowLine, pushApi, pushState, PushError, turnOnPush, unblockSteps, type PushState } from "@/lib/push";

// Where each moment may go (the server's `Moment::channels`): progress is
// never an email and never in the digest.
const NOW: Channel[] = ["desktop", "push"];
const KEPT: Channel[] = [...NOW, "digest"];
const NEEDS_YOU: Channel[] = [...KEPT, "email"];

const MOMENTS: { key: Moment; label: string; urgent?: boolean; to: Channel[] }[] = [
  { key: "needs_answer", label: "Needs your answer", urgent: true, to: NEEDS_YOU },
  { key: "failed", label: "Stopped or refused", to: NEEDS_YOU },
  { key: "pr_ready", label: "Pull request ready", to: KEPT },
  { key: "ask_start", label: "Ask before starting on my machine", urgent: true, to: ["desktop"] },
  { key: "machine_off", label: "My machine is off and work is waiting", urgent: true, to: KEPT },
  { key: "limit", label: "Claude plan limit hit", urgent: true, to: NOW },
  { key: "plan_ready", label: "Plan ready", to: NOW },
  { key: "started", label: "Started on my machine", to: NOW },
  { key: "review_findings", label: "Review findings on my PR", to: NOW },
  { key: "ci_failed", label: "CI failed on my PR", to: NOW },
  { key: "fixed", label: "A fix pushed to my PR", to: NOW },
  { key: "moved_to_cloud", label: "Moved to the cloud", to: NOW },
];

const CHANNELS: { key: Channel; label: string }[] = [
  { key: "desktop", label: "Desktop app" },
  { key: "push", label: "Browser and phone" },
  { key: "email", label: "Email" },
  { key: "digest", label: "Digest" },
];

const HOURS = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, "0");
  const v = `${h}:${i % 2 ? "30" : "00"}`;
  return { value: v, label: v };
});

function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function zones(current: string): { value: string; label: string }[] {
  let all: string[] = [];
  try {
    all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    all = [];
  }
  if (!all.includes("UTC")) all = ["UTC", ...all];
  if (current && !all.includes(current)) all = [current, ...all];
  return all.map((z) => ({ value: z, label: z }));
}

/** "5:12 PM" today, "yesterday 5:12 PM", or the date. */
function when(at?: string): string {
  if (!at) return "";
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `yesterday ${time}`;
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

/**
 * The one status a channel shows: its last delivery, its last failure, or
 * never. A desktop delivery macOS didn't confirm (an older CoderHelm app
 * showing it as Script Editor) says so, never "delivered".
 */
function ChannelStatus({ h }: { h: ChannelHealth }) {
  const failed = h.state === "failed";
  const ok = h.state === "delivered";
  const unconfirmed = ok && h.last_ok_confirmed === false;
  const text = failed ? `Last try ${when(h.last_fail_at)} · failed` : unconfirmed ? `Last sent ${when(h.last_ok_at)} · not confirmed` : ok ? `Last sent ${when(h.last_ok_at)} · delivered` : "Never sent";
  return (
    <span data-testid="channel-status" className={`inline-flex min-w-0 items-center gap-1.5 text-sm sm:whitespace-nowrap ${failed ? "text-bad" : "text-fg-muted"}`}>
      {(ok || failed) && <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${failed ? "bg-bad-solid" : unconfirmed ? "bg-warn-solid" : "bg-good-solid"}`} />}
      {text}
    </span>
  );
}

/** One channel: its name and what it reaches on the left; its status and one action on the right. */
function ChannelRow({ channel, name, children, status, action }: { channel: ChannelHealth["channel"]; name: string; children: ReactNode; status?: ReactNode; action?: ReactNode }) {
  return (
    <li id={`notify-${channel}`} className="flex min-w-0 scroll-mt-20 flex-col gap-3 px-4 py-4 target:bg-accent-soft sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6" data-testid={`notify-health-${channel}`}>
      {/* The name keeps at least 15rem; the status and action go under it when they don't fit beside it. */}
      <div className="min-w-0 flex-1 sm:basis-60">
        <p className="text-sm font-medium text-fg">{name}</p>
        <div className="mt-0.5 space-y-0.5 break-words text-sm text-fg-muted">{children}</div>
      </div>
      {(status || action) && (
        <div className="flex min-w-0 flex-col items-start gap-2 sm:shrink-0 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
          {status}
          {action}
        </div>
      )}
    </li>
  );
}

/** A failure's reason, or what to do about a delivery, under the channel's detail. */
function Reason({ h }: { h: ChannelHealth }) {
  if (h.state === "failed" && h.last_fail_reason) return <p className="break-words text-bad">{h.last_fail_reason}</p>;
  if (h.state === "delivered" && h.fix) return <p className="break-words text-warn">{h.fix}</p>;
  return null;
}

/** A desktop test in progress, or how it ended, as the row's status. */
type DesktopTest = { at: string; status?: TestStatus; line: string; sent: boolean };

/** What the row says while a desktop test runs and after: one status, one line per machine that didn't confirm. */
function DesktopTestStatus({ t }: { t: DesktopTest }) {
  const ms = t.status?.machines ?? [];
  const done = !t.sent || !!t.status?.done;
  const bad = !t.sent || ms.some((m) => m.state === "failed" || m.state === "missed");
  const unconfirmed = ms.some((m) => m.state === "handed");
  const allGood = t.sent && done && ms.length > 0 && ms.every((m) => m.state === "delivered");
  const text = !done
    ? `Sending a test${ms.length ? ` to ${ms.map((m) => m.name).join(", ")}` : ""}...`
    : allGood
      ? `Last sent ${when(t.at)} · delivered`
      : bad
        ? `Last try ${when(t.at)} · ${t.sent ? "not shown" : "not sent"}`
        : unconfirmed
          ? `Last sent ${when(t.at)} · not confirmed`
          : `Last sent ${when(t.at)} · delivered`;
  return (
    <span data-testid="channel-status" role="status" className={`inline-flex min-w-0 items-center gap-1.5 text-sm sm:whitespace-nowrap ${done && bad ? "text-bad" : "text-fg-muted"}`}>
      {done && <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${bad ? "bg-bad-solid" : unconfirmed ? "bg-warn-solid" : "bg-good-solid"}`} />}
      {text}
    </span>
  );
}

/** The lines under the desktop row after a test: why each machine didn't confirm it. */
function DesktopTestLines({ t }: { t: DesktopTest }) {
  if (!t.sent) return <p className="break-words text-bad" data-testid="desktop-test-line">{t.line}</p>;
  const lines = (t.status?.machines ?? []).filter((m) => m.line && m.state !== "delivered");
  return (
    <>
      {lines.map((m) => (
        <p key={m.name} className={`break-words ${m.state === "handed" ? "text-warn" : "text-bad"}`} data-testid="desktop-test-line">
          {m.line}
        </p>
      ))}
    </>
  );
}

/**
 * How long the page follows a desktop test. The server gives each machine
 * 15 seconds to answer; the page stops a little after that with a clear
 * result either way, never a "Sending..." that sits.
 */
const TEST_FOLLOW_MS = 20_000;

/** What the server waits for a machine's answer, as the timeout line says it. */
const TEST_WAIT_S = 15;

/** The machines that hadn't answered when the page stopped following, as missed. */
export function timedOut(id: string, last: TestStatus | undefined, target: string): TestStatus {
  const ms = last?.machines.length ? last.machines : target.split(", ").filter(Boolean).map((name) => ({ name, state: "waiting" as const }));
  return {
    id,
    done: true,
    machines: ms.map((m) =>
      m.state === "waiting" || m.state === "taken"
        ? { ...m, state: "missed" as const, line: `${m.name} didn't answer within ${TEST_WAIT_S} seconds. Check it's awake, and run coderhelm status there.` }
        : m,
    ),
  };
}

/** What "Open settings on my Mac" is doing: asking, opened on the Mac, or why not. */
type Opening = { line: string; state: "sending" | "opened" | "failed" };

/** The lines under the desktop row for Macs where macOS keeps CoderHelm's notifications off. */
function OffInMacos({ off }: { off: MacOff[] }) {
  return (
    <>
      {off.map((m) =>
        m.permission === "not_asked" ? (
          <p key={m.device_id} className="break-words text-bad" data-testid="desktop-off">
            Not allowed in macOS yet on {m.name}: in a terminal there, run <code className="rounded bg-control px-1.5 py-0.5 text-xs text-fg">coderhelm notifications fix</code> and choose Allow.
          </p>
        ) : (
          <p key={m.device_id} className="break-words text-bad" data-testid="desktop-off">
            Off in macOS on {m.name}: open settings on your Mac and turn on Allow notifications for CoderHelm.{" "}
            {m.can_open === false ? "Its CoderHelm is too old to open them from here: run coderhelm update there. " : m.online === false ? "It's offline now, so it can't open them from here. " : ""}
            <span className="text-fg-muted">
              Or, in a terminal on that Mac, run <code className="rounded bg-control px-1.5 py-0.5 text-xs text-fg">coderhelm notifications fix</code>.
            </span>
          </p>
        ),
      )}
    </>
  );
}

const NO_MACHINE = "No machine connected";

export function LocalNotifySettings() {
  const { toast } = useToast();
  const [n, setN] = useState<LocalNotify | null>(null);
  const [health, setHealth] = useState<ChannelHealth[]>([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [push, setPush] = useState(false);
  // This browser's own state, read without asking anything.
  const [here, setHere] = useState<PushState | null>(null);
  const [turningOn, setTurningOn] = useState(false);
  // Why turning on stopped, kept on the row (a toast alone vanishes).
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [desktopTest, setDesktopTest] = useState<DesktopTest | null>(null);
  const [opening, setOpening] = useState<Opening | null>(null);
  const zoneSaved = useRef(false);
  const following = useRef(0);
  useEffect(() => () => void (following.current += 1), []);

  const loadHealth = useCallback(() => {
    localApi.notifyHealth().then((h) => setHealth(h.channels ?? [])).catch(() => setHealth([]));
  }, []);
  const load = useCallback(() => {
    localApi
      .notify()
      .then(async (got) => {
        // The first visit saves the browser's time zone, so quiet hours
        // and the digest follow the person's clock, not UTC.
        if (got && !got.time_zone && !zoneSaved.current) {
          zoneSaved.current = true;
          try {
            got = await localApi.saveNotify({ ...got, time_zone: browserZone() });
          } catch {
            // Shown as the browser's zone; saved with the next change.
          }
        }
        setN(got);
      })
      .catch(() => setN(null));
    loadHealth();
    pushApi.key().then((k) => setPush(!!k.available)).catch(() => setPush(false));
    pushState().then(setHere).catch(() => setHere("unsupported"));
  }, [loadHealth]);
  useEffect(load, [load]);
  // Arriving from "Change" on Your machine (#notify-desktop): the row exists
  // once the choices have loaded, so scroll to it then.
  useEffect(() => {
    if (!n || typeof window === "undefined" || !window.location.hash.startsWith("#notify-")) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "center" });
  }, [n]);

  if (!n) return null;
  const zone = n.time_zone || browserZone();

  const save = async (next: LocalNotify, what: string) => {
    const before = n;
    setN(next);
    setSaving(true);
    try {
      setN(await localApi.saveNotify({ ...next, time_zone: next.time_zone || zone }));
      toast(`${what} saved`, "success");
    } catch (e) {
      setN(before);
      if (e instanceof ApiError && (e.status === 409 || e.status === 412)) {
        toast("These settings changed somewhere else. Showing the newest now.", "error");
        load();
      } else toast("Couldn't save that. Check your connection and try again.", "error");
    } finally {
      setSaving(false);
    }
  };

  /**
   * Follows a desktop test until each machine answered, then reloads the
   * row. Past the wait, the machines that hadn't answered say so.
   */
  const follow = async (id: string, at: string, line: string, target: string) => {
    const mine = ++following.current;
    const until = Date.now() + TEST_FOLLOW_MS;
    let last: TestStatus | undefined;
    while (following.current === mine && Date.now() < until) {
      await new Promise((r) => window.setTimeout(r, 1500));
      if (following.current !== mine) return;
      let st: TestStatus;
      try {
        st = await localApi.notifyTestStatus(id);
      } catch {
        continue;
      }
      last = st;
      setDesktopTest({ at, status: st, line, sent: true });
      if (st.done) break;
    }
    if (following.current !== mine) return;
    if (!last?.done) setDesktopTest({ at, status: timedOut(id, last, target), line, sent: true });
    loadHealth();
  };

  /** Reloads the row every few seconds for a while, until the Mac's heartbeat says macOS allows them. */
  const watchUntilOn = async (name: string) => {
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => window.setTimeout(r, 3000));
      let channels: ChannelHealth[];
      try {
        channels = (await localApi.notifyHealth()).channels ?? [];
      } catch {
        continue;
      }
      setHealth(channels);
      const d = channels.find((c) => c.channel === "desktop");
      if (!d?.off_in_macos?.some((m) => m.name === name)) {
        setOpening(null);
        toast(`Notifications are on for CoderHelm on ${name}`, "success");
        return;
      }
    }
  };

  /** "Open settings on my Mac": the Mac opens System Settings at CoderHelm's notifications. */
  const openSettings = async (m: MacOff) => {
    setOpening({ line: `Asking ${m.name} to open System Settings...`, state: "sending" });
    try {
      const r = await localApi.notifyOpenSettings(m.device_id);
      if (!r.sent || !r.id) {
        setOpening({ line: r.line, state: "failed" });
        return;
      }
      const until = Date.now() + TEST_FOLLOW_MS;
      let st: TestStatus | undefined;
      while (Date.now() < until) {
        await new Promise((res) => window.setTimeout(res, 1500));
        try {
          st = await localApi.notifyTestStatus(r.id);
        } catch {
          continue;
        }
        if (st.done) break;
      }
      const got = st?.machines[0];
      if (st?.done && got?.state === "delivered") {
        setOpening({ line: `System Settings is open on ${m.name}: turn on Allow notifications for CoderHelm and choose Banners.`, state: "opened" });
        void watchUntilOn(m.name);
      } else {
        setOpening({ line: got?.line || `${m.name} didn't answer within ${TEST_WAIT_S} seconds. Check it's awake, or run coderhelm notifications fix on it.`, state: "failed" });
      }
    } catch (e) {
      setOpening({
        line: e instanceof ApiError && e.status === 429 ? "A few were sent already. Try again in an hour, or open System Settings > Notifications > CoderHelm on your Mac." : "Couldn't reach your Mac. Try again.",
        state: "failed",
      });
    }
  };

  const test = async (channel: ChannelHealth["channel"]) => {
    setTesting(true);
    try {
      const r = await localApi.notifyTest(channel);
      if (channel === "desktop") {
        const at = new Date().toISOString();
        setDesktopTest({ at, line: r.line, sent: r.sent });
        if (r.sent && r.id) void follow(r.id, at, r.line, desktop.target);
        else if (!r.sent) toast(r.line, "error");
        else window.setTimeout(loadHealth, 4000);
      } else {
        toast(r.line, r.sent ? "success" : "error");
        window.setTimeout(loadHealth, 4000);
      }
    } catch (e) {
      toast(e instanceof ApiError && e.status === 429 ? "A few tests were sent already. Try again in an hour." : "Couldn't send a test. Try again.", "error");
    } finally {
      setTesting(false);
    }
  };

  const turnOn = async () => {
    setTurningOn(true);
    setPushNote(null);
    try {
      const st = await turnOnPush();
      // "dismissed" keeps the button: the person can answer and try again.
      setHere(st === "dismissed" ? "off" : st);
      if (st === "on") toast("Notifications are on for this browser", "success");
      else if (st === "dismissed") setPushNote(dismissedSteps());
      else if (st === "blocked") toast("The browser blocked notifications for CoderHelm. The steps to allow them are on the row.", "error");
      else if (st === "add_to_home") toast("On an iPhone, add CoderHelm to your Home Screen first, then turn them on there.", "error");
      else if (st === "unsupported") toast("This browser can't show notifications.", "error");
      loadHealth();
    } catch (e) {
      setPushNote(e instanceof PushError ? e.message : "Couldn't turn them on. Click Turn on again in a moment.");
    } finally {
      setTurningOn(false);
    }
  };

  const channels = CHANNELS.filter((c) => (c.key !== "push" || push) && (c.key !== "digest" || n.digest.on));
  const healthOf = (c: ChannelHealth["channel"]): ChannelHealth => health.find((h) => h.channel === c) ?? { channel: c, target: "", state: "none" };
  const desktop = healthOf("desktop");
  const pushH = healthOf("push");
  const email = healthOf("email");
  const noMachine = !desktop.target || desktop.target === NO_MACHINE;
  const off = noMachine ? [] : (desktop.off_in_macos ?? []);
  // Every machine is a Mac that won't show them: a test would go nowhere.
  const allOff = off.length > 0 && off.length >= desktop.target.split(", ").length;
  const openable = off.find((m) => m.permission === "denied" && m.can_open !== false && m.online !== false);
  const testButton = (c: ChannelHealth["channel"]) => {
    const blocked = c === "desktop" && allOff;
    return (
      <button
        type="button"
        className={buttonClass("secondary", "sm")}
        disabled={testing || blocked}
        title={blocked ? "Turn notifications on in macOS first" : undefined}
        aria-describedby={blocked ? "desktop-test-blocked" : undefined}
        onClick={() => void test(c)}
      >
        Send a test
      </button>
    );
  };
  const thisDevice = deviceLabel();
  const browser = browserName();
  const onPhone = /^(iPhone|iPad|Android)/.test(thisDevice);

  return (
    <div className="space-y-10" data-testid="local-notify">
      <section aria-labelledby="where-h" className="min-w-0">
        <h2 id="where-h" className="text-sm font-semibold text-fg">Where you get them</h2>
        <p className="mt-1 max-w-prose text-sm text-fg-muted">Each place CoderHelm can reach you about your runs, and the last thing it sent there. Every notification also stays under the bell at the top of CoderHelm.</p>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          <ChannelRow
            channel="desktop"
            name="Desktop app"
            status={
              desktopTest ? (
                <DesktopTestStatus t={desktopTest} />
              ) : off.length > 0 ? (
                <span data-testid="channel-status" className="inline-flex min-w-0 items-center gap-1.5 text-sm text-bad sm:whitespace-nowrap">
                  <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-bad-solid" />
                  Off in macOS
                </span>
              ) : noMachine && desktop.state === "none" ? undefined : (
                <ChannelStatus h={desktop} />
              )
            }
            action={
              noMachine ? (
                <Link href="/machine" className={buttonClass("secondary", "sm")}>
                  Set up your machine
                </Link>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {openable && (
                    <button type="button" className={buttonClass("primary", "sm")} disabled={opening?.state === "sending"} aria-busy={opening?.state === "sending"} onClick={() => void openSettings(openable)} data-testid="open-settings">
                      {opening?.state === "sending" ? "Opening on your Mac..." : off.length > 1 ? `Open settings on ${openable.name}` : "Open settings on my Mac"}
                    </button>
                  )}
                  {testButton("desktop")}
                </div>
              )
            }
          >
            <p>{noMachine ? "No machine connected yet." : `From the CoderHelm app on ${desktop.target}`}</p>
            {off.length > 0 && !desktopTest && <OffInMacos off={off} />}
            {allOff && (
              <p id="desktop-test-blocked" className="sr-only">
                Send a test waits until notifications are on in macOS.
              </p>
            )}
            {opening && (
              <p className={`break-words ${opening.state === "failed" ? "text-bad" : "text-fg-secondary"}`} role="status" data-testid="open-settings-line">
                {opening.line}
              </p>
            )}
            {desktopTest ? <DesktopTestLines t={desktopTest} /> : off.length > 0 ? null : <Reason h={desktop} />}
          </ChannelRow>

          {push && (
            <ChannelRow
              channel="push"
              name="Browser and phone"
              status={<ChannelStatus h={pushH} />}
              action={
                here === "off" ? (
                  <button type="button" className={buttonClass("primary", "sm")} disabled={turningOn} aria-busy={turningOn} onClick={() => void turnOn()} data-testid="push-turn-on">
                    {turningOn ? "Waiting for the browser..." : pushNote ? "Turn on again" : "Turn on in this browser"}
                  </button>
                ) : pushH.target ? (
                  testButton("push")
                ) : undefined
              }
            >
              {here === "on" ? (
                <p className="text-fg-secondary">On in this browser ({thisDevice})</p>
              ) : pushH.target ? (
                <p className="text-fg-secondary">On for {pushH.target}</p>
              ) : here === "off" ? (
                <p className="text-fg-secondary">Not on in this browser ({thisDevice}) yet</p>
              ) : null}
              {here === "on" && pushH.target && pushH.target !== thisDevice && <p>Turned on for: {pushH.target}</p>}
              {here === "off" && !pushNote && <p>Your browser will ask to allow notifications.{onPhone ? "" : " On a phone, open this page there and turn them on."}</p>}
              {pushNote && <p className="break-words text-bad" data-testid="push-note">{pushNote}</p>}
              {here === "blocked" && (
                <p data-testid="push-unblock">
                  Notifications are blocked for CoderHelm in this browser. {unblockSteps()}
                </p>
              )}
              {here === "on" && !onPhone && browser !== "Safari" && <p>{macAllowLine()}</p>}
              {here === "add_to_home" && <p>On an iPhone or iPad, add CoderHelm to your Home Screen first (Share, then Add to Home Screen) and open this page from there.</p>}
              {here === "unsupported" && <p>This browser can&rsquo;t show notifications. On a phone, open this page there.</p>}
              <Reason h={pushH} />
            </ChannelRow>
          )}

          <ChannelRow channel="email" name="Email" status={<ChannelStatus h={email} />} action={email.target ? testButton("email") : undefined}>
            <p className="break-words">{email.target || "Your account has no email address."}</p>
            {email.target && <p>Only when a run still needs you after 30 minutes and you haven&rsquo;t opened CoderHelm since. Never more than two a day.</p>}
            <Reason h={email} />
          </ChannelRow>
        </ul>
      </section>

      <section aria-labelledby="what-h" className="min-w-0">
        <h2 id="what-h" className="text-sm font-semibold text-fg">What you get</h2>
        <p className="mt-1 max-w-prose text-sm text-fg-muted">Pick which moments reach you, and where. Urgent ones are the ones waiting on you. Everything is under the bell, whatever you pick.</p>
        <div className="relative mt-3 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-fg-muted">
                <th className="py-2.5 pl-4 pr-2 text-left font-medium">Moment</th>
                {channels.map((c) => (
                  <th key={c.key} className="w-28 px-2 py-2.5 text-center font-medium sm:px-4">{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {MOMENTS.map((m) => (
                <tr key={m.key}>
                  <td className="py-2.5 pl-4 pr-2 text-fg">
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {m.label}
                      {m.urgent && <span className="rounded border border-warn-line px-1.5 text-xs text-warn">Urgent</span>}
                    </span>
                  </td>
                  {channels.map((c) => (
                    <td key={c.key} className="px-2 py-2.5 text-center sm:px-4">
                      {m.to.includes(c.key) ? (
                        <input
                          type="checkbox"
                          aria-label={`${m.label}: ${c.label}`}
                          checked={!!n.grid[m.key]?.[c.key]}
                          disabled={saving}
                          onChange={(e) => void save({ ...n, grid: { ...n.grid, [m.key]: { ...n.grid[m.key], [c.key]: e.target.checked } } }, m.label)}
                          className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                        />
                      ) : (
                        <span className="sr-only">Not offered</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <SettingsSection id="when" title="When">
        <SettingsRow
          label="Quiet hours"
          help="Nothing but urgent moments between these times."
          control={(ids) => (
            <div className="flex flex-wrap items-center gap-2">
              <Switch id={ids.inputId} labelledBy={ids.labelId} checked={n.quiet.on} disabled={saving} onChange={(on) => void save({ ...n, quiet: { ...n.quiet, on } }, "Quiet hours")} />
              <Select aria-label="Quiet hours from" value={n.quiet.from} disabled={saving || !n.quiet.on} onChange={(from) => void save({ ...n, quiet: { ...n.quiet, from } }, "Quiet hours")} options={HOURS} className="w-24" />
              <Select aria-label="Quiet hours to" value={n.quiet.to} disabled={saving || !n.quiet.on} onChange={(to) => void save({ ...n, quiet: { ...n.quiet, to } }, "Quiet hours")} options={HOURS} className="w-24" />
              <Select aria-label="Time zone" value={zone} disabled={saving} onChange={(time_zone) => void save({ ...n, time_zone }, "Time zone")} options={zones(zone)} className="w-52" />
            </div>
          )}
        />
        <SettingsRow
          layout="toggle"
          label="Let urgent ones through"
          help="A question, an approval, a machine that's off or a paused run still reaches you in quiet hours."
          control={(ids) => (
            <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={n.quiet.urgent_through} disabled={saving || !n.quiet.on} onChange={(v) => void save({ ...n, quiet: { ...n.quiet, urgent_through: v } }, "Urgent ones")} />
          )}
        />
        <SettingsRow
          label="Daily digest"
          help="One email a day with what still needs you and pull requests you haven't looked at. Skipped when there is nothing."
          control={(ids) => (
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label="Digest time" value={n.digest.at} disabled={saving || !n.digest.on} onChange={(at) => void save({ ...n, digest: { ...n.digest, at } }, "Digest time")} options={HOURS} className="w-24" />
              <Switch id={ids.inputId} labelledBy={ids.labelId} checked={n.digest.on} disabled={saving} onChange={(on) => void save({ ...n, digest: { ...n.digest, on } }, "Daily digest")} />
            </div>
          )}
        />
      </SettingsSection>
    </div>
  );
}
