"use client";

// Small pieces every local runs screen shares: where something runs (a
// laptop or the cloud), a machine's state, a command to copy, a progress bar
// and the one live dot.

import type { ReactNode } from "react";
import { CopyButton } from "../copy-button";
import { BanIcon, CheckIcon, CloudIcon, LaptopIcon, MoonIcon, PauseIcon, WarningIcon, WifiOffIcon, XIcon } from "../icons";
import { TONES, type Tone } from "../list/status";

/** A small icon box that sizes the 16px icons down. */
export function Ico({ children, size = "h-3.5 w-3.5", className = "" }: { children: ReactNode; size?: string; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center [&>svg]:h-full [&>svg]:w-full ${size} ${className}`}>
      {children}
    </span>
  );
}

/**
 * Where a run or a step happens: a laptop with the machine's name, or the
 * cloud. `title` is the whole sentence: the hover shows it, and a screen
 * reader says it in place of the short label.
 */
export function WhereChip({ place, label, title, testId }: { place: "local" | "cloud"; label: string; title?: string; testId?: string }) {
  return (
    <span
      data-testid={testId ?? "where-chip"}
      data-place={place}
      title={title}
      className="inline-flex min-w-0 max-w-48 items-center sm:max-w-56 gap-1.5 whitespace-nowrap rounded-full border border-line-strong bg-raised px-2 py-0.5 text-xs font-medium text-fg-secondary"
    >
      <Ico>{place === "local" ? <LaptopIcon /> : <CloudIcon />}</Ico>
      <span aria-hidden={title ? true : undefined} className="min-w-0 truncate">{label}</span>
      {title && <span className="sr-only">{title}</span>}
    </span>
  );
}

/** A pill with words, a dot or an icon: status is never colour alone. */
export function Pill({ tone, label, icon, testId }: { tone: Tone; label: string; icon?: "pause" | "x" | "moon" | "offline" | "warn" | "check" | "ban"; testId?: string }) {
  const look = TONES[tone];
  const i = icon === "pause" ? <PauseIcon /> : icon === "x" ? <XIcon /> : icon === "moon" ? <MoonIcon /> : icon === "offline" ? <WifiOffIcon /> : icon === "warn" ? <WarningIcon /> : icon === "check" ? <CheckIcon /> : icon === "ban" ? <BanIcon /> : null;
  return (
    <span data-testid={testId} className={`inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${look.chip}`}>
      {i ? <Ico size="h-3 w-3">{i}</Ico> : <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${look.dot}`} />}
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );
}

/** A machine's own state, kept apart from a run's (Ready, Online, Asleep, Offline, Not ready). */
export function MachinePill({ state, testId }: { state: string; testId?: string }) {
  switch (state) {
    case "ready":
    case "online":
      return <Pill tone="success" label={state === "ready" ? "Ready" : "Online"} testId={testId} />;
    case "busy":
      return <Pill tone="live" label="Busy" testId={testId} />;
    case "asleep":
      return <Pill tone="waiting" label="Asleep" icon="moon" testId={testId} />;
    case "offline":
      return <Pill tone="muted" label="Offline" icon="offline" testId={testId} />;
    case "paused":
      return <Pill tone="waiting" label="Paused" icon="pause" testId={testId} />;
    case "team_paused":
      return <Pill tone="waiting" label="Paused by team" icon="pause" testId={testId} />;
    case "not_ready":
      return <Pill tone="danger" label="Not ready" icon="warn" testId={testId} />;
    case "couldnt_check":
      return <Pill tone="waiting" label="Couldn't check" icon="warn" testId={testId} />;
    case "off":
      return <Pill tone="muted" label="Runs off" testId={testId} />;
    case "removed":
      return <Pill tone="danger" label="Removed" icon="ban" testId={testId} />;
    case "left":
      return <Pill tone="muted" label="Owner left" testId={testId} />;
    case "old":
      return <Pill tone="waiting" label="Out of date" icon="warn" testId={testId} />;
    default:
      return <Pill tone="muted" label={state} testId={testId} />;
  }
}

/** A command with a prompt and a Copy button. `wrap` shows a long one whole. */
export function CopyLine({ command, testId, large = false, wrap = false }: { command: string; testId?: string; large?: boolean; wrap?: boolean }) {
  return (
    <div
      data-testid={testId ?? "copy-line"}
      className={`flex min-w-0 items-center gap-3 rounded-lg border border-line-strong bg-inset ${large ? "py-2 pl-4 pr-2" : "py-1.5 pl-3 pr-1.5"}`}
    >
      <code className={`min-w-0 flex-1 ${wrap ? "[overflow-wrap:anywhere]" : "truncate"} font-mono text-fg ${large ? "text-sm" : "text-xs"}`} title={command}>
        <span aria-hidden="true" className="mr-2 select-none text-fg-muted">$</span>
        {command}
      </code>
      <CopyButton text={command} />
    </div>
  );
}

/** Progress as segments, one per task: done filled, the current one half. */
export function Segments({ done, of, current = true, label }: { done: number; of: number; current?: boolean; label?: string }) {
  const n = Math.max(1, Math.min(of, 8));
  return (
    <span role="img" aria-label={label ?? `${done} of ${of} tasks done`} className="inline-flex shrink-0 items-center gap-1">
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          className={`h-1 w-3 rounded-full transition-colors duration-300 ease-out motion-reduce:transition-none ${i < done ? "bg-info-solid" : i === done && current ? "bg-info-solid/50" : "bg-control-hover"}`}
        />
      ))}
    </span>
  );
}

/** The one live indicator: a dot that pulses every 2 s, still with reduced motion. */
export function LiveDot({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full bg-info-solid animate-pulse [animation-duration:2s] motion-reduce:animate-none ${className}`} />;
}

/** A labelled value in a card: "Runs, 30 days 14 / 12 merged". */
export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-numeric text-fg-strong">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-fg-muted">{sub}</p>}
    </div>
  );
}

/** The initials avatar the admin list and Navigator use. */
export function Initials({ name }: { name: string }) {
  const ini = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span aria-hidden="true" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-control text-xs font-medium text-fg-secondary">
      {ini}
    </span>
  );
}
