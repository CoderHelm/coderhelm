/**
 * The look of Stripe's card fields (they live in Stripe's frame, so no class
 * of ours reaches them): Stripe's Appearance API, filled from our own tokens
 * and our own field, so the card number sits next to "Billing email" and
 * looks like the same form.
 *
 * Two rules from Stripe make this more than a list of values:
 *  - the main colours must be solid colours (no `var()`, no `rgba()`), so
 *    they are read from the `--ch-*` variables when the page runs and any
 *    translucent one is laid onto the canvas behind it;
 *  - the frame can't see our CSS, so the field's size, padding, radius,
 *    font and label are measured from a real `inputClass` field on the page
 *    (`measureField`), not copied by hand: on a phone our fields grow to
 *    16px (Safari zooms on anything smaller), and the card fields follow.
 *
 * No hex colour is written here: the values are the tokens'
 * (src/app/tokens.css, mirrored in src/lib/tokens.ts).
 */

import type { Appearance } from "@stripe/stripe-js";
import { inputClass } from "@/components/ui";
import { LIGHT_TOKENS, TOKENS } from "@/lib/tokens";

/** The roles the card fields use. */
const ROLES = [
  "canvas",
  "line-strong",
  "line-emphasis",
  "fg",
  "fg-secondary",
  "fg-muted",
  "fg-subtle",
  "fg-disabled",
  "bad",
  "bad-solid",
  "good-solid",
  "warn-solid",
  "accent-solid",
  "focus",
] as const;
type Role = (typeof ROLES)[number];
export type Palette = Record<Role, string>;

export type Theme = "dark" | "light";

/** The page's theme: dark today; `data-theme="light"` on <html> when a light theme exists. */
export function currentTheme(): Theme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/** The token values when the page can't be read (before it runs). */
export function fallbackPalette(theme: Theme): Palette {
  const src: Record<string, string> = theme === "light" ? LIGHT_TOKENS : TOKENS;
  return Object.fromEntries(
    ROLES.map((r) => [r, src[r] ?? TOKENS[r as keyof typeof TOKENS]]),
  ) as Palette;
}

type Rgba = [number, number, number, number];

/** "#09090b", "#abc", "rgb(24 24 27 / 0.5)", "rgba(24, 24, 27, 0.5)" as numbers; null for anything else. */
export function parseColor(value: string): Rgba | null {
  const v = value.trim().toLowerCase();
  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (hex) {
    let h = hex[1];
    if (h.length === 3)
      h = h
        .split("")
        .map((c) => c + c)
        .join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const fn = v.match(/^rgba?\(([^)]+)\)$/);
  if (fn) {
    const parts = fn[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const [r, g, b] = parts.slice(0, 3).map(Number);
    const a =
      parts[3] === undefined
        ? 1
        : parts[3].endsWith("%")
          ? Number(parts[3].slice(0, -1)) / 100
          : Number(parts[3]);
    if ([r, g, b, a].some((x) => Number.isNaN(x))) return null;
    return [r, g, b, a];
  }
  return null;
}

const toHex = ([r, g, b]: Rgba) =>
  `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;

/** A colour laid onto an opaque backdrop: the opaque colour the eye sees. */
export function flatten(color: string, backdrop: string): string {
  const c = parseColor(color);
  const b = parseColor(backdrop) ?? [0, 0, 0, 1];
  if (!c) return backdrop;
  const a = c[3];
  return toHex([
    c[0] * a + b[0] * (1 - a),
    c[1] * a + b[1] * (1 - a),
    c[2] * a + b[2] * (1 - a),
    1,
  ]);
}

/** The token values the page is drawn with now, each a solid hex colour. */
export function readPalette(theme: Theme = currentTheme()): Palette {
  const fallback = fallbackPalette(theme);
  if (typeof window === "undefined") return fallback;
  const css = getComputedStyle(document.documentElement);
  const read = (r: Role) =>
    css.getPropertyValue(`--ch-${r}`).trim() || fallback[r];
  const canvas = flatten(read("canvas"), fallback.canvas);
  return Object.fromEntries(
    ROLES.map((r) => [r, r === "canvas" ? canvas : flatten(read(r), canvas)]),
  ) as Palette;
}

/** Our field as drawn: what the card fields copy. */
export interface FieldMetrics {
  fontFamily: string;
  size: string;
  lineHeight: string;
  paddingY: string;
  paddingX: string;
  radius: string;
  height: string;
  labelSize: string;
  labelLineHeight: string;
  labelGap: string;
  /** `text-caption`: Stripe's consent line, like ours under the button. */
  captionSize: string;
  captionLineHeight: string;
}

/** `inputClass` above `sm:` (15px), for when nothing can be measured. */
export const DEFAULT_FIELD: FieldMetrics = {
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  size: "15px",
  lineHeight: "22px",
  paddingY: "6px",
  paddingX: "12px",
  radius: "6px",
  height: "36px",
  labelSize: "15px",
  labelLineHeight: "22px",
  labelGap: "6px",
  captionSize: "13px",
  captionLineHeight: "18px",
};

/**
 * Draws one of our fields with its label off screen, reads them and removes
 * them. Called when the card fields are created and again when the page
 * crosses the phone width.
 */
export function measureField(): FieldMetrics {
  if (typeof document === "undefined") return DEFAULT_FIELD;
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText =
    "position:absolute;left:-10000px;top:0;width:320px;visibility:hidden";
  const label = document.createElement("label");
  label.className = "text-sm font-medium text-fg";
  label.textContent = "Billing email";
  const caption = document.createElement("p");
  caption.className = "text-caption";
  caption.textContent = "Consent";
  const input = document.createElement("input");
  input.className = inputClass;
  input.tabIndex = -1;
  box.append(label, input, caption);
  document.body.append(box);
  try {
    const i = getComputedStyle(input);
    const l = getComputedStyle(label);
    const c = getComputedStyle(caption);
    const lh = (s: CSSStyleDeclaration) =>
      s.lineHeight === "normal"
        ? `${Math.round(parseFloat(s.fontSize) * 1.4)}px`
        : s.lineHeight;
    return {
      fontFamily: i.fontFamily || DEFAULT_FIELD.fontFamily,
      size: i.fontSize,
      lineHeight: lh(i),
      paddingY: i.paddingTop,
      paddingX: i.paddingLeft,
      radius: i.borderTopLeftRadius,
      height: `${Math.round(input.getBoundingClientRect().height)}px`,
      labelSize: l.fontSize,
      labelLineHeight: lh(l),
      // The settings Field puts 6px (mb-1.5) under its label.
      labelGap: "6px",
      captionSize: c.fontSize,
      captionLineHeight: lh(c),
    };
  } finally {
    box.remove();
  }
}

/** Whether the person asked for less motion. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * The Appearance for the card fields, from a palette and our field's
 * metrics. `stripeAppearance()` with no arguments reads both from the page.
 */
export function stripeAppearance(
  opts: {
    theme?: Theme;
    palette?: Palette;
    field?: FieldMetrics;
    reducedMotion?: boolean;
  } = {},
): Appearance {
  const theme = opts.theme ?? currentTheme();
  const p = opts.palette ?? readPalette(theme);
  const f = opts.field ?? measureField();
  const ring = `2px solid ${p.focus}`;
  // Our field's height is set by `min-h-9` (and 44px on a phone), not by its
  // padding: the card field's padding makes up the same height.
  const fill = (parseFloat(f.height) - parseFloat(f.lineHeight) - 2) / 2;
  const padY = `${Math.max(parseFloat(f.paddingY) || 0, Number.isFinite(fill) ? fill : 0)}px`;
  return {
    theme: theme === "light" ? "stripe" : "night",
    labels: "above",
    inputs: "spaced",
    disableAnimations: opts.reducedMotion ?? prefersReducedMotion(),
    variables: {
      fontFamily: f.fontFamily,
      fontSizeBase: f.size,
      fontWeightNormal: "400",
      fontWeightMedium: "500",
      fontLineHeight: f.lineHeight,
      spacingUnit: "4px",
      gridRowSpacing: "16px",
      gridColumnSpacing: "12px",
      borderRadius: f.radius,
      colorPrimary: p["accent-solid"],
      // Our fields sit on the canvas (inputClass: bg-canvas).
      colorBackground: p.canvas,
      colorText: p.fg,
      colorTextSecondary: p["fg-muted"],
      colorTextPlaceholder: p["fg-subtle"],
      colorDanger: p["bad-solid"],
      colorSuccess: p["good-solid"],
      colorWarning: p["warn-solid"],
      iconColor: p["fg-muted"],
      focusBoxShadow: "none",
      focusOutline: ring,
      logoColor: theme === "light" ? "dark" : "light",
      tabLogoColor: theme === "light" ? "dark" : "light",
      blockLogoColor: theme === "light" ? "dark" : "light",
    },
    rules: {
      // The settings Field's label: text-sm font-medium text-fg, 6px above the control.
      ".Label": {
        color: p.fg,
        fontSize: f.labelSize,
        lineHeight: f.labelLineHeight,
        fontWeight: "500",
        marginBottom: f.labelGap,
      },
      ".Input": {
        border: `1px solid ${p["line-strong"]}`,
        boxShadow: "none",
        padding: `${padY} ${f.paddingX}`,
        lineHeight: f.lineHeight,
      },
      ".Input:hover": { borderColor: p["line-emphasis"] },
      ".Input:focus": {
        borderColor: p["line-emphasis"],
        boxShadow: "none",
        outline: ring,
        outlineOffset: "1px",
      },
      ".Input--invalid": {
        borderColor: p["bad-solid"],
        boxShadow: "none",
        color: p.fg,
      },
      ".Input::placeholder": { color: p["fg-subtle"] },
      ".Input:autofill": { backgroundColor: p.canvas },
      ".Input:disabled": { color: p["fg-disabled"] },
      // The settings Field's error: text-sm text-bad, 6px under the control.
      ".Error": { color: p.bad, fontSize: f.labelSize, marginTop: "6px" },
      ".Tab": {
        border: `1px solid ${p["line-strong"]}`,
        backgroundColor: p.canvas,
        boxShadow: "none",
      },
      ".Tab:hover": { borderColor: p["line-emphasis"] },
      ".Tab--selected": {
        borderColor: p["accent-solid"],
        boxShadow: `0 0 0 1px ${p["accent-solid"]}`,
      },
      ".Tab:focus": { outline: ring, outlineOffset: "1px", boxShadow: "none" },
      // A caption, as our own consent line under the button.
      ".TermsText": {
        color: p["fg-muted"],
        fontSize: f.captionSize,
        lineHeight: f.captionLineHeight,
      },
    },
  };
}
