import Link from "next/link";
import { TemplateIcon } from "@/components/icons";
import { cardClass } from "@/components/page";
import { focusRing } from "@/components/ui";
import type { VoyageTemplate } from "@/lib/voyages";

const END: Record<string, string> = { e2e_preview: "e2e on the preview", requests_staging: "requests suite on staging", person: "a person checks it", none: "no end check" };

/**
 * The template a new voyage starts from: its milestones in order with their
 * end checks, the checks every item carries, and its gates. The breakdown
 * keeps this shape. `leave` drops the template and keeps the way in.
 */
export function TemplateShape({ template, leave }: { template: VoyageTemplate; leave?: string }) {
  const ms = template.milestones ?? [];
  const checks = template.checks ?? [];
  const gates = template.gates ?? [];
  return (
    <section className={`${cardClass} sm:p-5`} data-testid="from-template" aria-label={`Template: ${template.title}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 shrink-0 text-fg-muted [&_svg]:h-full [&_svg]:w-full"><TemplateIcon /></span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-fg">From the template {template.title}</p>
            <p className="mt-0.5 text-xs text-fg-muted">The breakdown keeps these milestones, checks and gates. Describe the work below and CoderHelm fills them in.</p>
          </div>
        </div>
        {leave && (
          <Link href={leave} className={`rounded text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline ${focusRing}`}>
            Start without it
          </Link>
        )}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <p className="text-xs font-medium text-fg-muted">Milestones</p>
          <ol className="mt-2 space-y-2" data-testid="template-milestones">
            {ms.map((m, i) => (
              <li key={m.title} className="flex min-w-0 gap-2 text-sm">
                <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-control text-xs font-semibold text-fg">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-fg">{m.title}</span>
                  <span className="block text-xs text-fg-muted">Ends: {m.end_check_detail || END[m.end_check] || m.end_check}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="min-w-0 space-y-4">
          {checks.length > 0 && (
            <div>
              <p className="text-xs font-medium text-fg-muted">Every item is done when</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-fg-secondary" data-testid="template-checks">
                {checks.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          {gates.length > 0 && (
            <div>
              <p className="text-xs font-medium text-fg-muted">Gates</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-fg-secondary" data-testid="template-gates">
                {gates.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
