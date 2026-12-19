import type { ReactNode } from "react";
import { CheckIcon } from "@/components/icons";
import { SectionHeading, cardClass } from "@/components/page";
import { buttonClass, type ButtonVariant } from "@/components/ui";

const STEPS = ["Describe it", "Review the breakdown", "Create"];

/** The three steps of a new voyage, across the page: done ones ticked, the current one filled. */
export function Steps({ at }: { at: 1 | 2 | 3 }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-0" aria-label="New voyage, 3 steps" data-testid="voyage-steps">
      {STEPS.map((name, i) => {
        const k = i + 1;
        const state = k < at ? "done" : k === at ? "now" : "todo";
        return (
          <li key={name} aria-current={state === "now" ? "step" : undefined} className={`flex items-center gap-2 text-sm ${state === "done" ? "text-fg-secondary" : state === "now" ? "font-medium text-fg-strong" : "text-fg-muted"}`}>
            {state === "done" ? (
              <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full bg-good-soft text-good [&_svg]:h-3 [&_svg]:w-3"><CheckIcon /></span>
            ) : state === "now" ? (
              <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full bg-inverse text-xs font-semibold text-fg-inverse">{k}</span>
            ) : (
              <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full border border-line-strong text-xs text-fg-muted">{k}</span>
            )}
            <span>
              {name}
              <span className="sr-only">{state === "done" ? " (done)" : state === "now" ? " (current step)" : ""}</span>
            </span>
            {i < STEPS.length - 1 && <span aria-hidden="true" className="mx-3 h-px w-12 bg-line-strong max-sm:hidden" />}
          </li>
        );
      })}
    </ol>
  );
}

/** A titled card in a side rail. */
export function SideCard({ title, action, children, testId, className = "" }: { title: ReactNode; action?: ReactNode; children: ReactNode; testId?: string; className?: string }) {
  return (
    <section className={`${cardClass} ${className}`.trim()} data-testid={testId}>
      <div className="flex items-baseline justify-between gap-2">
        <SectionHeading>{title}</SectionHeading>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A repo or other short name, in the accent chip. */
export function RepoChip({ repo }: { repo: string }) {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-sm border border-accent-line bg-accent-soft px-1.5 text-xs text-accent-strong" data-testid="repo-chip">
      {repo}
    </span>
  );
}

/** The message of a failed request, in plain words. */
export function problemText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/** Plain words, with repo names, file paths and anything in backticks set as code. */
export function Words({ text, repos = [] }: { text: string; repos?: string[] }) {
  const names = [...repos].sort((a, b) => b.length - a.length).map((r) => r.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"));
  const path = "[\\w-]+(?:[./][\\w-]+)*\\.(?:tsx?|jsx?|rb|py|go|rs|md|css|json|ya?ml|sql)";
  const re = new RegExp(`(\`[^\`\n]+\`|${path}${names.length ? `|${names.join("|")}` : ""})`, "g");
  return (
    <>
      {text.split(re).map((part, i) =>
        i % 2 ? (
          <code key={i} className="rounded bg-control px-1 py-px font-mono text-code-inline text-fg">{part.replace(/^`|`$/g, "")}</code>
        ) : (
          part
        ),
      )}
    </>
  );
}


/** A small spinning ring, in the text's color; still when motion is reduced. */
export function Spinner() {
  return <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-fg-secondary motion-reduce:animate-none" />;
}

/**
 * A button that says what it is doing while busy without changing its width:
 * both labels sit in one grid cell and the wider one sets the size, so the
 * buttons beside it never move when it is pressed.
 */
export function BusyButton({
  busy,
  busyLabel,
  children,
  variant = "primary",
  size = "md",
  className = "",
  ...rest
}: { busy: boolean; busyLabel: string; children: ReactNode; variant?: ButtonVariant; size?: "sm" | "md" } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  return (
    <button type="button" aria-busy={busy || undefined} className={`${buttonClass(variant, size)} ${className}`.trim()} {...rest}>
      <span className="grid">
        <span className={`col-start-1 row-start-1 ${busy ? "invisible" : ""}`}>{children}</span>
        <span aria-hidden={!busy} className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-2 ${busy ? "" : "invisible"}`}>
          <Spinner />
          {busyLabel}
        </span>
      </span>
    </button>
  );
}

/**
 * The bottom of a way's card: why the primary button is off, or what is
 * happening now, on the left (one line kept for it, so nothing moves when it
 * changes), and the buttons on the right.
 */
export function PanelFooter({ note, busy = false, children }: { note?: ReactNode; busy?: boolean; children: ReactNode }) {
  return (
    <div className="mt-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-line pt-4" data-testid="panel-footer">
      <p className="mr-auto flex min-h-6 min-w-0 flex-1 basis-48 items-center gap-2 text-xs text-fg-muted" aria-live="polite" data-testid="panel-note">
        {busy && <Spinner />}
        {note}
      </p>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

/** What happens after this step, in order: the side rail of each way in before there is a draft. */
export function NextSteps({ title = "What happens next", steps, children, testId = "next-steps" }: { title?: string; steps: ReactNode[]; children?: ReactNode; testId?: string }) {
  return (
    <SideCard title={title} testId={testId}>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm text-fg-secondary">
            <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line-strong text-xs text-fg-muted text-numeric">{i + 1}</span>
            <span className="min-w-0">{s}</span>
          </li>
        ))}
      </ol>
      {children && <div className="mt-4 border-t border-line pt-4">{children}</div>}
    </SideCard>
  );
}

/**
 * Every way in shares one frame, so switching ways moves nothing: the same
 * width, the main card at least `min-h-112` tall with its footer at the
 * bottom, and the side rail the same width at the same place.
 */
export function WayFrame({ main, rail, testId }: { main: ReactNode; rail: ReactNode; testId?: string }) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]" data-testid={testId}>
      <div className={`${cardClass} flex min-h-112 flex-col sm:p-5`} data-testid="way-panel">{main}</div>
      <aside className="min-w-0 space-y-4" data-testid="way-rail">{rail}</aside>
    </div>
  );
}
