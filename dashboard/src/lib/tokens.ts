/**
 * The design tokens for code that cannot take a CSS class or variable: chart
 * libraries (recharts draws SVG attributes), the QR code canvas, Mermaid's
 * and the highlighter's themes. Values mirror `--ch-*` in src/app/tokens.css;
 * `npm run lint` (ui-lint) fails when one drifts from its CSS twin. Anything
 * that can take a class uses the class (`text-fg-muted`, `bg-surface`).
 */
export const TOKENS = {
  canvas: "#09090b",
  raised: "#18181b",
  control: "#27272a",
  line: "#27272a",
  "line-strong": "#3f3f46",
  "line-emphasis": "#52525b",
  "fg-strong": "#fafafa",
  fg: "#f4f4f5",
  "fg-secondary": "#d4d4d8",
  "fg-muted": "#a1a1aa",
  "fg-subtle": "#71717a",
  "good-solid": "#34d399",
  "warn-solid": "#fbbf24",
  "bad-solid": "#f87171",
  "info-solid": "#38bdf8",
  "accent-solid": "#3b82f6",
  "chart-1": "#3987e5",
  "chart-2": "#d95926",
  "chart-3": "#2ba99b",
  "chart-4": "#a77de8",
  "chart-5": "#c9a227",
  "done-solid": "#a78bfa",
} as const;

/** The chart pieces every chart shares: grid, cursor, axis ticks, legend. */
export const CHART = {
  grid: TOKENS.line,
  cursorLine: TOKENS["line-strong"],
  /** The hover band behind a bar: the line color at 40%. */
  cursorFill: `${TOKENS.line}66`,
  tick: TOKENS["fg-subtle"],
  legend: TOKENS["fg-muted"],
  /** Axis and legend text: the caption size (13px), as everywhere else. */
  fontSize: 13,
} as const;

/** The QR code for an authenticator app: white modules on a clear background. */
export const QR_DARK = "#ffffff";
export const QR_LIGHT = "#00000000";
