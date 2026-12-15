import type { ReactNode } from "react";
import { CheckIcon } from "@/components/icons";
import { SectionHeading, cardClass } from "@/components/page";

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

