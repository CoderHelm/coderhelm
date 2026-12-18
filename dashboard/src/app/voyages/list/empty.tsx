import Link from "next/link";
import { ComposeIcon, VoyageIcon, TemplateIcon } from "@/components/icons";
import { Section } from "@/components/page";
import { buttonClass, focusRing } from "@/components/ui";
import type { VoyageTemplate } from "@/lib/voyages";
import { UploadIcon } from "../parts";

const STEPS = [
  { title: "Describe", text: "Describe the idea in a sentence or rough notes, or bring a spec, a PDF, a Figma link, a Jira epic or GitHub issues." },
  { title: "Review", text: "CoderHelm reads it with your code and App map, and proposes milestones and items. You edit before anything is made." },
  { title: "Run", text: "Items run in order, on the cloud, a laptop or by a person. You see where it stands every day." },
];

/** Templates as cards that start a voyage from them: a new voyage already shaped by the template, from an idea by default. */
export function TemplateCards({ templates }: { templates: VoyageTemplate[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-3" data-testid="templates">
      {templates.map((t) => (
        <li key={t.id} className="min-w-0">
          <Link href={`/voyages/new?way=idea&template=${encodeURIComponent(t.id)}`} className={`flex h-full items-start gap-3 rounded-lg border border-line bg-surface p-3 hover:border-line-emphasis ${focusRing}`}>
            <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 shrink-0 text-fg-muted [&_svg]:h-full [&_svg]:w-full"><TemplateIcon /></span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">{t.title}</span>
              <span className="block text-xs text-fg-muted">{t.text}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** No voyage yet, and CoderHelm is reading the team's Jira epics: they come in as voyages that wait for Start. */
export function ReadingEpics() {
  return (
    <div className="mt-6 rounded-lg border border-line bg-surface" data-testid="reading-epics" aria-busy="true">
      <div className="flex flex-col items-center px-6 py-12 text-center">
        <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-inset text-fg-muted [&_svg]:h-5 [&_svg]:w-5">
          <VoyageIcon />
        </span>
        <h2 className="mt-4 text-xl font-semibold text-fg-strong">Reading your Jira epics</h2>
        <p className="mt-2 max-w-md text-sm text-fg-muted" role="status">
          Each open epic becomes a voyage with its issues as items. Nothing runs until you start it.
        </p>
        <div className="mt-6 w-full max-w-md space-y-2" aria-hidden="true">
          <div className="h-3 w-full animate-pulse rounded-full bg-control motion-reduce:animate-none" />
          <div className="h-3 w-4/5 animate-pulse rounded-full bg-control motion-reduce:animate-none" />
          <div className="h-3 w-3/5 animate-pulse rounded-full bg-control motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}

/** No voyage yet: what a voyage is, the ways in (an idea first), how it works, and templates. */
export function FirstVoyage({ templates, canStart }: { templates: VoyageTemplate[]; canStart: boolean }) {
  return (
    <>
      <div className="mt-6 rounded-lg border border-line bg-surface" data-testid="first-voyage">
        <div className="flex flex-col items-center px-6 py-12 text-center">
          <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-inset text-fg-muted [&_svg]:h-5 [&_svg]:w-5">
            <VoyageIcon />
          </span>
          <h2 className="mt-4 text-xl font-semibold text-fg-strong">Start your first voyage</h2>
          <p className="mt-2 max-w-md text-sm text-fg-muted">
            A voyage is a bigger piece of work, from an idea or a spec to merged code. CoderHelm breaks it down with your code in view and runs it in order. Jira is optional.
          </p>
          {canStart && (
            <div className="mt-6 flex w-full flex-col justify-center gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
              <Link href="/voyages/new?way=idea" className={`${buttonClass("primary", "lg")} whitespace-nowrap`}>
                <span className="-ml-0.5 mr-1.5 inline-flex h-3.5 w-3.5 [&_svg]:h-full [&_svg]:w-full"><ComposeIcon /></span>
                Describe an idea
              </Link>
              <Link href="/voyages/new?way=spec" className={`${buttonClass("secondary", "lg")} whitespace-nowrap`}>
                <span className="-ml-0.5 mr-1.5 inline-flex"><UploadIcon size={14} /></span>
                Upload a spec
              </Link>
              <Link href="/voyages/new?way=tickets" className={`${buttonClass("ghost", "lg")} whitespace-nowrap`}>
                Start from a Jira epic
              </Link>
            </div>
          )}
        </div>
      </div>
      <Section title="How it works">
        <ol className="grid gap-3 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="min-w-0 rounded-lg border border-line bg-surface p-4">
              <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-control text-xs font-semibold text-fg">{i + 1}</span>
              <p className="mt-3 text-sm font-medium text-fg">{s.title}</p>
              <p className="mt-1 text-sm text-fg-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </Section>
      {templates.length > 0 && canStart && (
        <Section title="Or start from a template">
          <TemplateCards templates={templates} />
        </Section>
      )}
    </>
  );
}
