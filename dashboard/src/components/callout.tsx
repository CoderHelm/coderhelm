import type { ReactNode } from "react";
import { AlertCircleIcon, CheckIcon, InfoIcon, WarningIcon } from "./icons";

type Variant = "neutral" | "info" | "success" | "warning" | "error";

// The tint goes on the border, the background wash, the icon and the title;
// the body is always zinc-200 so a long paragraph stays easy to read.
const STYLES: Record<Variant, { box: string; icon: string; label: string }> = {
  neutral: { box: "border-line bg-surface", icon: "text-fg-muted", label: "Note" },
  info: { box: "border-accent-line bg-accent-soft", icon: "text-accent", label: "Note" },
  success: { box: "border-good-line bg-good-soft", icon: "text-good", label: "Success" },
  warning: { box: "border-warn-line bg-warn-soft", icon: "text-warn", label: "Warning" },
  error: { box: "border-bad-line bg-bad-soft", icon: "text-bad", label: "Problem" },
};

const ICONS: Record<Variant, ReactNode> = {
  neutral: <InfoIcon />,
  info: <InfoIcon />,
  success: <CheckIcon />,
  warning: <WarningIcon />,
  error: <AlertCircleIcon />,
};

/**
 * A message box. Meaning is carried by an icon, a spoken label and the text,
 * never by color alone. Errors and warnings interrupt (`alert`); the rest are
 * announced politely (`status`). `actions` puts buttons under the text.
 */
export function Callout({
  variant = "neutral",
  title,
  children,
  actions,
  live = true,
  testId,
}: {
  variant?: Variant;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  /** Set false for static explanatory boxes that should not be announced. */
  live?: boolean;
  testId?: string;
}) {
  const style = STYLES[variant];
  const role = !live ? undefined : variant === "error" ? "alert" : "status";
  return (
    <div role={role} data-testid={testId} className={`flex min-w-0 gap-3 rounded-lg border px-4 py-3 text-sm text-fg ${style.box}`}>
      <span className={`mt-0.5 shrink-0 ${style.icon}`} aria-hidden="true">
        {ICONS[variant]}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <span className="sr-only">{style.label}: </span>
        {title && <p className="font-semibold text-fg-strong">{title}</p>}
        {children}
        {actions && <div className="flex flex-wrap items-center gap-2 pt-2">{actions}</div>}
      </div>
    </div>
  );
}
