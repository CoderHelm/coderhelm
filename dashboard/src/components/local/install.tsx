"use client";

// Your machine, before a machine is connected: one confident hero with three
// numbered steps, one big command with OS tabs, the Homebrew and Claude Code
// ways, and a status line that flips from "Waiting for your Mac" to
// "Connected" in place, with no animation. The ping on the waiting dot is the
// page's only motion, and it stops with reduced motion.

import { useState, type ReactNode } from "react";
import { BoxIcon, CheckIcon, CloudIcon, FolderIcon, GaugeIcon, GlobeIcon, LaptopIcon, LockIcon, PlayIcon, TerminalIcon } from "../icons";
import { buttonClass, focusRing } from "../ui";
import { installCommands, type Os } from "@/lib/local-runs";
import { CopyLine, Ico, LiveDot, Pill, WhereChip } from "./parts";

type Tab = "macos" | "linux" | "wsl";
const TABS: { value: Tab; label: string }[] = [
  { value: "macos", label: "macOS" },
  { value: "linux", label: "Linux" },
  { value: "wsl", label: "Windows (WSL)" },
];

export function InstallHero({
  command,
  connected,
  onOpen,
  os = "macos",
}: {
  /** The server's one-line install command (a self-hosted install's own address). */
  command: string;
  /** Set once a machine has connected: the status line says so and every step is done. */
  connected: { name: string; claude: string; mac?: boolean } | null;
  /** Opens the control centre once connected. */
  onOpen?: () => void;
  os?: Os;
}) {
  const [tab, setTab] = useState<Tab>(os === "linux" ? "linux" : os === "wsl" ? "wsl" : "macos");
  const cmds = installCommands(command);
  const word = tab === "macos" ? "Mac" : "machine";
  const steps: { n: number; title: string; sub: string; state: "done" | "now" | "next" }[] = [
    { n: 1, title: "Install", sub: "One line in your terminal", state: connected ? "done" : "now" },
    { n: 2, title: "Allow", sub: "One click in your browser, and one Claude sign in", state: connected ? "done" : "next" },
    { n: 3, title: "Done", sub: "Give it a ticket", state: connected ? "now" : "next" },
  ];
  return (
    <section aria-labelledby="install-title" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="install-hero">
      <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 p-5 sm:p-10">
          <p className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
            <span className="rounded-sm border border-accent-line bg-accent-soft px-1.5 text-xs font-medium text-accent-strong">New</span>
            About 2 minutes
          </p>
          <h2 id="install-title" className="mt-3 text-xl font-semibold text-fg-strong">Your tickets, coded by your own Claude, on your machine</h2>
          <p className="mt-2 max-w-prose text-sm text-fg-secondary">
            Give a ticket to CoderHelm and it runs in Claude Code on your laptop, on your Claude account. CoderHelm still plans it, checks the work and opens the pull request with you as the author.
          </p>

          <ol className="mt-6 grid gap-3 sm:grid-cols-3" aria-label="Setup steps">
            {steps.map((s) => (
              <li
                key={s.n}
                className={`flex min-w-0 items-start gap-3 rounded-lg border px-4 py-4 ${s.state === "now" ? "border-line-emphasis bg-raised" : "border-line bg-surface"}`}
                data-testid={`setup-step-${s.n}`}
                data-state={s.state}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    s.state === "done" ? "bg-good-soft text-good" : s.state === "now" ? "bg-inverse text-fg-inverse" : "border border-line-strong text-fg-muted"
                  }`}
                >
                  {s.state === "done" ? <Ico size="h-3.5 w-3.5"><CheckIcon /></Ico> : s.n}
                </span>
                <span className="min-w-0">
                  <span className="sr-only">{s.state === "done" ? "Done: " : s.state === "now" ? "Now: " : "Next: "}</span>
                  <span className="block text-sm font-medium text-fg">{s.title}</span>
                  <span className="mt-0.5 block text-xs text-fg-muted">{s.sub}</span>
                </span>
              </li>
            ))}
          </ol>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-medium text-fg">Run this in a terminal</h3>
            <div role="tablist" aria-label="Your system" className="inline-flex gap-0.5 rounded-lg border border-line-strong bg-raised p-0.5">
              {TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.value}
                  onClick={() => setTab(t.value)}
                  className={`min-h-8 rounded-md px-3 text-sm max-md:min-h-11 ${tab === t.value ? "bg-control-hover text-fg" : "text-fg-muted hover:text-fg"} ${focusRing}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3">
            <CopyLine command={cmds[tab]} large testId="install-command" />
          </div>
          <dl className="mt-4 grid gap-x-4 gap-y-2 text-xs text-fg-muted sm:grid-cols-[max-content_minmax(0,1fr)]">
            <dt>With Homebrew</dt>
            <dd className="min-w-0">
              <code className="rounded-sm border border-line bg-inset px-1.5 py-0.5 font-mono text-xs text-fg-secondary [overflow-wrap:anywhere]">{cmds.brew}</code>
            </dd>
            <dt>In Claude Code</dt>
            <dd className="min-w-0">
              <code className="rounded-sm border border-line bg-inset px-1.5 py-0.5 font-mono text-xs text-fg-secondary">{cmds.plugin}</code> in any session with the CoderHelm plugin
            </dd>
          </dl>

          <div
            role="status"
            aria-live="polite"
            data-testid="machine-status"
            data-state={connected ? "connected" : "waiting"}
            className="mt-6 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3"
          >
            {connected ? (
              <>
                <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full bg-good-soft text-good"><Ico size="h-3 w-3"><CheckIcon /></Ico></span>
                <span className="min-w-0 text-sm font-medium text-fg">You&rsquo;re set. Tickets given to CoderHelm that are assigned to you now run on this {connected.mac === false ? "machine" : "Mac"}.</span>
                <span className="text-xs text-fg-muted">{connected.name}</span>
                {connected.claude && <span className="text-xs text-fg-muted">{connected.claude}</span>}
                {onOpen && (
                  <button type="button" onClick={onOpen} className={`${buttonClass("primary", "sm")} ml-auto`} data-testid="open-machine">
                    Open your machine
                  </button>
                )}
              </>
            ) : (
              <>
                <span aria-hidden="true" className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-info-solid opacity-60 animate-ping [animation-duration:2s] motion-reduce:hidden" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-info-solid" />
                </span>
                <span className="text-sm font-medium text-fg">Waiting for your {word}…</span>
                <span className="text-xs text-fg-muted">This flips by itself the moment it connects.</span>
              </>
            )}
          </div>
        </div>
        <Preview />
      </div>
    </section>
  );
}

/** "What you'll see": a run as it looks on the run page, so the promise is concrete. */
function Preview() {
  const tasks = [
    { t: "Add the saved_carts table", s: "done" },
    { t: "Add the Save for later button", s: "now" },
    { t: "Show saved carts on the account page", s: "next" },
  ];
  return (
    <aside aria-label="What you'll see" className="min-w-0 border-t border-line bg-raised p-5 sm:p-6 lg:border-l lg:border-t-0">
      <p className="text-xs text-fg-muted">What you&rsquo;ll see</p>
      <div className="mt-3 rounded-lg border border-line-strong bg-surface p-4" aria-hidden="true">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="live" label="Running" />
          <WhereChip place="local" label="Your MacBook" testId="preview-where" />
        </div>
        <p className="mt-3 text-sm font-medium text-fg-strong">Let shoppers save a cart for later</p>
        <p className="mt-0.5 text-xs text-fg-muted">ACME-412 · task 2 of 5</p>
        <ol className="mt-3 space-y-2 border-t border-line pt-3">
          {tasks.map((x) => (
            <li key={x.t} className="flex items-center gap-2.5 text-xs">
              {x.s === "done" ? (
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-good-soft text-good"><Ico size="h-2.5 w-2.5"><CheckIcon /></Ico></span>
              ) : x.s === "now" ? (
                <span className="flex h-4 w-4 items-center justify-center rounded-full border border-info-line bg-info-soft"><span className="h-1.5 w-1.5 rounded-full bg-info-solid" /></span>
              ) : (
                <span className="h-4 w-4 rounded-full border border-line-emphasis" />
              )}
              <span className={x.s === "now" ? "font-medium text-fg" : x.s === "done" ? "text-fg-secondary" : "text-fg-muted"}>{x.t}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 border-t border-line pt-3 text-xs text-fg-muted">Updated 4 s ago from your MacBook</p>
      </div>
      <p className="mt-3 text-xs text-fg-muted">Then CoderHelm checks the work in a clean copy and opens the PR, with you as the author.</p>
    </aside>
  );
}

const GETS: { icon: ReactNode; title: string; sub: string }[] = [
  { icon: <TerminalIcon />, title: "Your real toolchain", sub: "Your installed tools and warm caches." },
  { icon: <BoxIcon />, title: "Failed CI checks", sub: "Run the way the job runs them, on your own toolchain." },
  { icon: <GaugeIcon />, title: "Your Claude plan", sub: "Your own plan's tokens, not the team's." },
  { icon: <GlobeIcon />, title: "Your company network", sub: "Internal hosts your team allows, such as a private registry." },
];

/** What you get from a run on your own machine. */
export function WhatYouGet() {
  return (
    <section aria-labelledby="gets-h" className="min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 id="gets-h" className="text-sm font-semibold text-fg">What you get</h2>
      <ul className="mt-4 space-y-4">
        {GETS.map((g) => (
          <li key={g.title} className="flex items-start gap-3">
            <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-fg-muted [&>svg]:h-3.5 [&>svg]:w-3.5">{g.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">{g.title}</span>
              <span className="block text-xs text-fg-muted">{g.sub}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The trade-offs, said plainly. */
export function GoodToKnow({ minutes }: { minutes: number | undefined }) {
  const items: { icon: ReactNode; text: string }[] = [
    { icon: <CloudIcon />, text: `If your laptop is asleep or off, you choose what happens: CoderHelm's cloud takes over after ${minutes ?? 10} minutes (the default), it starts right away in the cloud, or it waits for your laptop.` },
    { icon: <FolderIcon />, text: "Runs use their own copy of each repo. Your files are never touched." },
    { icon: <LockIcon />, text: "Keys, live databases and log connections stay on CoderHelm. Nothing new reaches your laptop." },
    { icon: <PlayIcon />, text: "Nothing starts by itself. A run starts only when someone gives a ticket to CoderHelm or adds the label." },
  ];
  return (
    <section aria-labelledby="know-h" className="min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 id="know-h" className="text-sm font-semibold text-fg">Good to know</h2>
      <ul className="mt-4 space-y-3">
        {items.map((x) => (
          <li key={x.text} className="flex items-start gap-3 text-sm text-fg-secondary">
            <Ico className="mt-1 text-fg-muted">{x.icon}</Ico>
            {x.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** On a phone: setup happens in a terminal, so the page sends the link to the computer. */
export function PhoneSetup({ email, onSend, sent }: { email?: string; onSend: () => void; sent: string | null }) {
  return (
    <div className="space-y-6" data-testid="phone-setup">
      <section className="rounded-lg border border-line bg-surface p-5 text-center">
        <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-control text-fg-secondary [&>svg]:h-5 [&>svg]:w-5">
          <LaptopIcon />
        </span>
        <h2 className="mt-4 text-xl font-semibold text-fg-strong">Set up on your computer</h2>
        <p className="mt-2 text-base text-fg-secondary">Your tickets run in Claude Code on your laptop. Setup takes one line in a terminal, so it happens there.</p>
        <button type="button" onClick={onSend} disabled={!!sent} className={`${buttonClass("primary", "md")} mt-5 w-full sm:w-auto`} data-testid="send-link">
          {sent ? "Sent" : "Send me the link"}
        </button>
        <p className="mt-3 text-sm text-fg-muted" role="status">
          {sent ? `Sent to ${sent}. Open it on your computer.` : `Emails ${email || "you"} a link that opens this page on your computer.`}
        </p>
      </section>
      <WhatYouGet />
    </div>
  );
}

/** A small live line for elsewhere on the page. */
export function LiveLine({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LiveDot />
      {children}
    </span>
  );
}
