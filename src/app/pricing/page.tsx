import Link from "next/link";
import type { Metadata } from "next";
import { PLANS, pageBySlug, type Plan } from "@/content/site";
import { pageMetadata } from "@/lib/seo";
import { Shell } from "@/components/PageView";
import { Inline } from "@/components/Md";
import { PRICING_LIVE } from "@/content/flags";

// The pricing page: three plans, the monthly or annual switch, the relay in
// one line, then plain questions. Until paid plans start (flags.ts) a note
// under the heading says they are coming soon and everything is free.
//
// The switch is two radio buttons, so it works with no JavaScript: the
// section holding them shows the annual price while "Annual" is checked.

export const metadata: Metadata = pageMetadata(pageBySlug("pricing")!);

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const primary = "inline-flex w-full items-center justify-center rounded-md border border-transparent bg-text-primary px-5 py-2.5 text-[15px] font-medium text-surface transition-opacity hover:opacity-85";
const secondary = "inline-flex w-full items-center justify-center rounded-md border border-line bg-panel px-5 py-2.5 text-[15px] font-medium text-text-primary transition-colors hover:bg-surface-raised";

function Check() {
  return (
    <svg className="mt-[5px] h-4 w-4 flex-none text-text-muted" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// A price in the display serif. Its "$" is drawn with two bars, so the sign
// is set in the sans (one bar), on the same baseline and sized to the
// figures' height; the figures stay in the serif, so "$99" and "Free" match.
function Amount({ text, className }: { text: string; className: string }) {
  if (!text.startsWith("$")) return <p className={className}>{text}</p>;
  return (
    <p className={className} aria-label={text}>
      <span aria-hidden="true" className="mr-[0.03em] font-sans text-[0.78em] font-normal tracking-normal">
        $
      </span>
      <span aria-hidden="true">{text.slice(1)}</span>
    </p>
  );
}

function Price({ plan }: { plan: Plan }) {
  const big = "font-serif text-[2.75rem] font-medium leading-none tracking-[-0.02em] text-text-primary";
  // Two lines tall on every card, so the dividers below line up whichever
  // price shows.
  const note = "mt-2 min-h-[2.5rem] text-sm leading-5 text-text-muted";
  if (!plan.annualPrice) {
    return (
      <div>
        <Amount className={big} text={plan.price} />
        <p className={note}>{plan.priceNote}</p>
      </div>
    );
  }
  return (
    <div>
      <div data-billing="monthly" className="group-has-[#billing-annual:checked]/pricing:hidden">
        <Amount className={big} text={plan.price} />
        <p className={note}>{plan.priceNote}</p>
      </div>
      <div data-billing="annual" className="hidden group-has-[#billing-annual:checked]/pricing:block">
        <Amount className={big} text={plan.annualPrice} />
        <p className={note}>{plan.annualNote}</p>
      </div>
    </div>
  );
}

function PlanCard({ plan }: { plan: Plan }) {
  const external = !plan.cta.href.startsWith("/");
  return (
    <li
      aria-labelledby={`plan-${plan.id}`}
      className={`flex flex-col rounded-xl border bg-panel p-6 sm:p-7 ${plan.highlight ? "border-accent shadow-[0_0_0_1px_var(--color-accent)]" : "border-line"}`}
    >
      <div className="flex items-center gap-2.5">
        <h2 id={`plan-${plan.id}`} className="text-lg font-semibold text-text-primary">
          {plan.name}
        </h2>
        {plan.badge && (
          <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent-text">{plan.badge}</span>
        )}
      </div>
      <p className="mt-1 text-[15px] text-text-secondary">{plan.tagline}</p>
      <div className="mt-6">
        <Price plan={plan} />
      </div>
      <ul className="mt-6 grid gap-2.5 border-t border-line pt-6">
        {plan.features.map((f) => (
          <li key={f} className="flex gap-3 text-[15px] leading-relaxed text-text-secondary">
            <Check />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-8">
        {external ? (
          <a href={plan.cta.href} className={plan.highlight ? primary : secondary}>
            {plan.cta.label}
          </a>
        ) : (
          <Link href={plan.cta.href} className={plan.highlight ? primary : secondary}>
            {plan.cta.label}
          </Link>
        )}
      </div>
    </li>
  );
}

// The monthly or annual switch: a radio group drawn as one segmented control.
function BillingSwitch() {
  const option =
    "flex cursor-pointer items-center gap-2 rounded-md px-4 py-1.5 text-sm font-medium text-text-secondary transition-colors has-[:checked]:bg-panel has-[:checked]:text-text-primary has-[:checked]:shadow-[0_1px_2px_rgba(24,24,27,0.08)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent-text";
  return (
    <fieldset className="inline-flex rounded-lg border border-line bg-surface-raised p-1">
      <legend className="sr-only">Billing period</legend>
      <label className={option}>
        <input type="radio" name="billing" id="billing-monthly" value="monthly" defaultChecked className="sr-only" />
        Monthly
      </label>
      <label className={option}>
        <input type="radio" name="billing" id="billing-annual" value="annual" className="sr-only" />
        Annual
        <span className="rounded-full bg-accent/10 px-2 py-px text-xs font-medium text-accent-text">Save 20%</span>
      </label>
    </fieldset>
  );
}

export default function PricingPage() {
  const page = pageBySlug("pricing")!;
  const faq = page.sections.find((s) => s.id === "faq")!;
  const questions = faq.blocks.find((b) => b.type === "faq");
  return (
    <Shell page={page}>
      <div className={`${wrap} group/pricing pb-16 pt-14 sm:pt-20`}>
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-balance font-serif text-4xl font-medium tracking-[-0.015em] sm:text-6xl">{page.h1}</h1>
          <p className="mt-5 text-lg leading-relaxed text-text-secondary">{page.lede}</p>
          {page.heroNote && (
            <p className="mx-auto mt-6 max-w-xl rounded-lg border border-accent/40 bg-accent/5 px-4 py-3 text-[15px] leading-relaxed text-text-primary">
              {page.heroNote}
            </p>
          )}
          <div className="mt-8">
            <BillingSwitch />
          </div>
        </div>
        <ul className="mt-12 grid gap-5 lg:grid-cols-3">
          {PLANS.map((p) => (
            <PlanCard key={p.id} plan={p} />
          ))}
        </ul>
        <p className="mx-auto mt-10 max-w-3xl text-center text-base leading-relaxed text-text-secondary">
          <strong className="font-semibold text-text-primary">Self-hosted is free.</strong>{" "}
          Using CoderHelm&apos;s hosted address, GitHub App, Jira app or email from a self-hosted install? That&apos;s the relay: $19 a month per install{PRICING_LIVE ? "" : ", coming soon"}, the first month free, included with Team.
        </p>
      </div>

      <section aria-labelledby="faq-h" className="border-t border-line">
        <div className={`${wrap} grid gap-10 py-16 lg:grid-cols-[1fr_2fr] lg:gap-16 lg:py-20`}>
          <h2 id="faq-h" className="font-serif text-[2rem] font-medium leading-[1.1] tracking-[-0.01em] sm:text-[2.5rem]">
            {faq.heading}
          </h2>
          <dl className="grid gap-px overflow-hidden rounded-xl border border-line bg-line">
            {questions?.type === "faq" &&
              questions.items.map((q) => (
                <div key={q.q} className="bg-surface p-6">
                  <dt className="text-base font-semibold text-text-primary">{q.q}</dt>
                  <dd className="mt-2 text-[15px] leading-relaxed text-text-secondary">
                    <Inline text={q.a} />
                  </dd>
                </div>
              ))}
          </dl>
        </div>
      </section>
    </Shell>
  );
}
