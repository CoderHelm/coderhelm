// The one status vocabulary for every list: a handful of tones (the colour
// and whether it pulses) and the group words the toolbar toggles use. Pages
// map their own status codes onto these, so "waiting" is the same amber and
// "Done" the same word on Runs, Reviewer, Plans and the rest.

/** What a status means to the person reading the list. */
export type Tone =
  | "live" // working right now (pulses)
  | "queued" // about to start (pulses, dimmer)
  | "waiting" // blocked on CI, a person or time
  | "attention" // needs someone to act outside the app
  | "success" // finished well
  | "merged" // landed
  | "danger" // failed, blocked
  | "info" // something to know, not a problem (Notified, Posted)
  | "neutral" // finished, nothing to say
  | "muted"; // left out, archived, skipped

export interface ToneLook {
  /** Small round dot. */
  dot: string;
  /** Text colour for the status word or a summary line. */
  text: string;
  /** Border + background + text for a chip. */
  chip: string;
  /** The dot pulses while the thing is moving. */
  pulse?: boolean;
}

export const TONES: Record<Tone, ToneLook> = {
  live: { dot: "bg-sky-400", text: "text-sky-300", chip: "border-sky-500/30 bg-sky-500/10 text-sky-300", pulse: true },
  queued: { dot: "bg-sky-400/60", text: "text-sky-300", chip: "border-sky-500/20 bg-sky-500/5 text-sky-300", pulse: true },
  waiting: { dot: "bg-amber-400", text: "text-amber-300", chip: "border-amber-500/30 bg-amber-500/10 text-amber-300" },
  attention: { dot: "bg-orange-400", text: "text-orange-300", chip: "border-orange-500/30 bg-orange-500/10 text-orange-300" },
  success: { dot: "bg-emerald-400", text: "text-emerald-300", chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" },
  merged: { dot: "bg-violet-400", text: "text-violet-300", chip: "border-violet-500/30 bg-violet-500/10 text-violet-300" },
  danger: { dot: "bg-red-400", text: "text-red-300", chip: "border-red-500/30 bg-red-500/10 text-red-300" },
  info: { dot: "bg-blue-400", text: "text-blue-300", chip: "border-blue-500/30 bg-blue-500/10 text-blue-200" },
  neutral: { dot: "bg-zinc-400", text: "text-zinc-300", chip: "border-zinc-700 bg-zinc-800/60 text-zinc-300" },
  muted: { dot: "bg-zinc-600", text: "text-zinc-400", chip: "border-zinc-800 bg-transparent text-zinc-400" },
};

/** A status as a list shows it: its words, its tone, and whether it is still moving. */
export interface StatusLook {
  label: string;
  tone: Tone;
  /** Still moving: the dot pulses (and a page may keep refreshing). */
  live?: boolean;
  /**
   * A shape instead of the dot, for a list whose statuses must read apart
   * without colour (a colour-blind reader, a grey screenshot): each state
   * keeps its own outline, and its words beside it.
   */
  shape?: Shape;
}

/** The status outlines a list may use instead of a dot. */
export type Shape = "check" | "cross" | "diamond" | "hexagon" | "flag" | "ring" | "triangle" | "square" | "return" | "link" | "bars";

const SHAPE_PATH: Record<Shape, React.ReactNode> = {
  check: <path d="M2.5 6.5l2.2 2.2L9.5 3.5" />,
  cross: <path d="M3 3l6 6M9 3l-6 6" />,
  diamond: <path d="M6 1.5L10.5 6 6 10.5 1.5 6z" />,
  hexagon: <path d="M6 1l4.3 2.5v5L6 11 1.7 8.5v-5z" />,
  flag: <path d="M2.5 11V1.5M2.5 2h6.5l-1.5 2.5L9 7H2.5" />,
  ring: <circle cx="6" cy="6" r="4" />,
  triangle: <path d="M6 1.5l4.8 8.5H1.2z" />,
  square: <rect x="2" y="2" width="8" height="8" rx="1" />,
  return: <path d="M9.5 9V6.5A2.5 2.5 0 007 4H2.5M4.5 2L2.5 4l2 2" />,
  link: <path d="M5 7l2-2M4.2 8.8l-.6.6a1.8 1.8 0 01-2.5-2.5l1.6-1.6a1.8 1.8 0 012.5 0M7.8 3.2l.6-.6a1.8 1.8 0 012.5 2.5L9.3 6.7a1.8 1.8 0 01-2.5 0" />,
  bars: <path d="M2 3h8M2 6h8M2 9h8" />,
};

/** A status outline in the tone's colour; decorative, its words sit beside it. */
export function ShapeIcon({ shape, tone, live, className = "" }: { shape: Shape; tone: Tone; live?: boolean; className?: string }) {
  const look = TONES[tone];
  const pulse = live ?? look.pulse;
  return (
    <svg
      aria-hidden="true"
      data-shape={shape}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${look.text} ${pulse ? "animate-pulse motion-reduce:animate-none" : ""} ${className}`}
    >
      {SHAPE_PATH[shape]}
    </svg>
  );
}

/** The group words every status toggle uses, in this order. */
export type StatusGroup = "active" | "waiting" | "attention" | "done" | "failed" | "closed" | "off";

export const GROUP_LABEL: Record<StatusGroup | "all", string> = {
  all: "All",
  active: "Active",
  waiting: "Waiting",
  attention: "Needs attention",
  done: "Done",
  failed: "Failed",
  closed: "Closed",
  off: "Off",
};

/** The tone a group's header dot uses. */
export const GROUP_TONE: Record<StatusGroup, Tone> = {
  active: "live",
  waiting: "waiting",
  attention: "attention",
  done: "success",
  failed: "danger",
  closed: "muted",
  off: "muted",
};

/** "needs_input" → "Needs input": unknown codes still read as words. */
export function statusWords(code: string | null | undefined): string {
  if (!code) return "Unknown";
  const words = code.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function StatusDot({ tone, live, className = "" }: { tone: Tone; live?: boolean; className?: string }) {
  const look = TONES[tone];
  const pulse = live ?? look.pulse;
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${look.dot} ${pulse ? "animate-pulse motion-reduce:animate-none" : ""} ${className}`}
    />
  );
}

/** Dot and word, no box: the status line inside a row. */
export function StatusText({ look }: { look: StatusLook }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium ${TONES[look.tone].text}`}>
      {look.shape ? (
        <ShapeIcon shape={look.shape} tone={look.tone} live={look.live} />
      ) : (
        <StatusDot tone={look.tone} live={look.live} className="!h-1.5 !w-1.5" />
      )}
      {look.label}
    </span>
  );
}

/**
 * A tag: a short word in a pill (a verdict, a category, "Ask me first"). The
 * one tag look; a status is `StatusText` (dot and word). A tag never grows
 * past its row: a long one is cut with an ellipsis and shown whole on hover.
 */
export function Chip({ tone = "neutral", children, title }: { tone?: Tone; children: React.ReactNode; title?: string }) {
  const hover = title ?? (typeof children === "string" ? children : undefined);
  return (
    <span
      title={hover}
      className={`inline-flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[tone].chip}`}
    >
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
