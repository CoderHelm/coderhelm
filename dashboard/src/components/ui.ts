// Shared class strings for the small form components, so focus rings and
// button shapes stay identical everywhere they are used.
export const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg";

export const inputClass =
  "w-full min-h-9 px-3 py-1.5 bg-canvas border border-line-strong rounded-md text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fg";

/** An input whose value is an identifier or something people copy: a label name, a URL, a key. */
export const monoInputClass = `${inputClass} font-mono`;

// ── Buttons ─────────────────────────────────────────────────────────
//
// One shape, four looks, two sizes. A button is as wide as its text; on a
// phone a form's main button may fill the row with `fullWidthOnPhone`, never
// wider screens (`npm run lint` warns on `w-full` that reaches `sm:`).

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

const BUTTON_BASE =
  "inline-flex items-center justify-center rounded-md font-medium transition-colors motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50";

const BUTTON_LOOK: Record<ButtonVariant, string> = {
  primary: "bg-inverse text-fg-inverse hover:bg-inverse-hover",
  secondary: "bg-control border border-line-strong text-fg-secondary hover:bg-control-hover",
  danger: "bg-bad-soft border border-bad-line text-bad hover:bg-bad-solid/20",
  ghost: "text-fg-muted hover:text-fg hover:bg-hover",
};

// Below `md:` every size is at least 44px tall (globals.css also holds every
// <button> to it), so a thumb can hit it; the drawn look is unchanged above.
const BUTTON_SIZE: Record<ButtonSize, string> = {
  sm: "min-h-8 max-md:min-h-11 px-3 py-1 text-xs max-sm:text-sm",
  md: "min-h-9 max-md:min-h-11 px-4 py-1.5 text-sm",
  // The one large call to action on an empty page.
  lg: "min-h-11 px-6 py-2 text-base",
};

/** The class string for a button: `buttonClass("danger", "sm")`. */
export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md"): string {
  return `${BUTTON_BASE} ${BUTTON_LOOK[variant]} ${BUTTON_SIZE[size]} ${focusRing}`;
}

export const primaryButton = buttonClass("primary");
export const secondaryButton = buttonClass("secondary");
export const dangerButton = buttonClass("danger");
export const ghostButton = buttonClass("ghost");
export const smallPrimaryButton = buttonClass("primary", "sm");
export const smallSecondaryButton = buttonClass("secondary", "sm");
export const smallDangerButton = buttonClass("danger", "sm");

/** Full width on a phone, its own width from `sm:` up. The only full-width a button gets. */
export const fullWidthOnPhone = "w-full sm:w-auto";

export const linkButton =
  `inline-flex items-center min-h-6 py-0.5 text-sm text-fg-secondary underline underline-offset-4 hover:text-fg rounded ${focusRing}`;
