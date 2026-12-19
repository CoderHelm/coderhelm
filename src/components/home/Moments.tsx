import type { CSSProperties, ReactNode } from "react";
import type { MomentId } from "@/content/types";

// The home page's story, one ticket's day at Fernway, an invented online shop.
// Each moment is one small piece of the product drawn in HTML with the
// dashboard's design tokens (the `ch-*` colors in globals.css), cropped to the
// one thing that matters. They follow the page's theme, stay sharp at every
// size, and the people, tickets and files are made up.

const card = "rounded-xl border border-ch-line bg-ch-canvas shadow-[0_1px_2px_rgba(24,24,27,0.04),0_16px_40px_-20px_rgba(24,24,27,0.22)]";
const mono = "font-mono text-[12.5px]";

type Person = "Priya" | "Dana" | "Sam" | "Leo" | "Ana";
const TINT: Record<Person, string> = {
  Priya: "bg-ch-done-soft text-ch-done",
  Dana: "bg-ch-accent-soft text-ch-accent",
  Sam: "bg-ch-good-soft text-ch-good",
  Leo: "bg-ch-warn-soft text-ch-warn",
  Ana: "bg-ch-bad-soft text-ch-bad",
};

export function Avatar({ who, size = "h-7 w-7 text-[12px]" }: { who: Person; size?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex flex-none items-center justify-center rounded-full font-semibold ${size} ${TINT[who]}`}>
      {who[0]}
    </span>
  );
}

// CoderHelm's mark, as it shows beside its comments in the product.
export function Bot({ size = "h-7 w-7" }: { size?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex flex-none items-center justify-center rounded-full bg-ch-inverse ${size}`}>
      <svg viewBox="96 86 320 340" className="h-[55%] w-[55%]">
        <polygon points="106,416 158,416 226,96 174,96" fill="var(--ch-fg-inverse)" />
        <polygon points="196,416 248,416 316,96 264,96" fill="#3B82F6" />
        <polygon points="286,416 338,416 406,96 354,96" fill="var(--ch-fg-inverse)" />
      </svg>
    </span>
  );
}

function Check({ className = "h-4 w-4 text-ch-good-solid" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="7.25" fill="currentColor" opacity="0.14" />
      <path d="M4.75 8.25l2.1 2.1 4.4-4.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Ring({ className = "h-4 w-4 text-ch-line-strong" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 2.5" />
    </svg>
  );
}

function Tag({ tone, children }: { tone: "good" | "bad" | "warn" | "done" | "accent" | "plain"; children: ReactNode }) {
  const tones = {
    good: "bg-ch-good-soft text-ch-good",
    bad: "bg-ch-bad-soft text-ch-bad",
    warn: "bg-ch-warn-soft text-ch-warn",
    done: "bg-ch-done-soft text-ch-done",
    accent: "bg-ch-accent-soft text-ch-accent",
    plain: "bg-ch-control text-ch-fg-secondary",
  } as const;
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-medium ${tones[tone]}`}>{children}</span>;
}

const i = (n: number) => ({ "--i": n }) as CSSProperties;

// ---------------------------------------------------------------- hero

// The ticket as it lands on Wednesday morning, set on a paper panel so it
// holds its side of the hero, with the line from Priya that starts the day.
export function HeroTicket() {
  return (
    <div className="ticket-arrive relative rounded-2xl bg-surface-raised p-3 sm:p-5">
      <div className={`${card} w-full p-5 sm:p-7`}>
        <div className="flex items-center gap-2.5 text-[13px] text-ch-fg-muted">
          <span aria-hidden="true" className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] bg-ch-good-solid">
            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none"><path d="M4 8.5l2.5 2.5L12 5.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
          <span className="font-mono text-ch-fg-secondary">FWY-318</span>
          <span>Story</span>
          <span className="ml-auto">Sprint 24</span>
        </div>
        <p className="mt-4 text-[22px] font-semibold leading-snug tracking-[-0.015em] text-ch-fg-strong sm:text-[24px]">Show refunds in the order history</p>
        <p className="mt-2 text-[15px] leading-relaxed text-ch-fg-muted">Shoppers can&apos;t see refunds on past orders, so they write to support.</p>
        <ul className="mt-4 grid gap-2 text-[14px] text-ch-fg-secondary">
          {["Each refund shows under its order, with its amount and date", "Amounts show in the order's currency"].map((c) => (
            <li key={c} className="flex gap-2.5">
              <Ring className="mt-0.5 h-4 w-4 flex-none text-ch-line-strong" />
              {c}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-ch-line pt-4 text-[13px]">
          <span className="flex items-center gap-2">
            <span className="text-ch-fg-subtle">Reporter</span>
            <Avatar who="Priya" size="h-6 w-6 text-[11px]" />
            <span className="text-ch-fg">Priya</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="text-ch-fg-subtle">Assignee</span>
            <Bot size="h-6 w-6" />
            <span className="text-ch-fg">CoderHelm</span>
          </span>
        </div>
      </div>
      {/* Priya's comment, pinned to the ticket's corner. */}
      <div className={`${card} relative -mt-3 ml-6 flex gap-3 p-4 sm:ml-12`}>
        <Avatar who="Priya" />
        <div className="min-w-0">
          <p className="text-[13px] text-ch-fg-muted">
            <span className="font-medium text-ch-fg-strong">Priya</span> <span className="font-mono text-ch-fg-subtle">9:12 AM</span>
          </p>
          <p className="mt-1 text-[15px] leading-relaxed text-ch-fg">Giving this one to CoderHelm. Dana, it can run on your Mac.</p>
        </div>
      </div>
    </div>
  );
}

export const DAY: { at: string; label: string; href: string }[] = [
  { at: "Last Tuesday", label: "A rule", href: "#rule" },
  { at: "9:14 AM", label: "The plan", href: "#plan" },
  { at: "9:20 AM", label: "Dana's Mac", href: "#machine" },
  { at: "10:05 AM", label: "Sam steers", href: "#steer" },
  { at: "11:40 AM", label: "The review", href: "#review" },
  { at: "1:02 PM", label: "Merged", href: "#merge" },
  { at: "2:14 AM", label: "An alarm", href: "#night" },
];

// The day's stops: a line across on wide screens, a rail down on phones.
// Each stop links to its part of the page.
export function DayStrip() {
  return (
    <nav aria-label="One ticket's day">
      <ol className="relative grid gap-0 sm:grid-cols-7">
        <span aria-hidden="true" className="day-line absolute inset-x-[7%] top-[7px] hidden h-px bg-ch-line-strong sm:block" />
        <span aria-hidden="true" className="day-line-y absolute bottom-3 left-[7px] top-3 w-px bg-ch-line-strong sm:hidden" />
        {DAY.map((d, n) => (
          <li key={d.href} className="day-stop relative" style={i(n)}>
            <a href={d.href} className="group flex items-baseline gap-4 py-2 sm:flex-col sm:items-center sm:gap-0 sm:py-0 sm:text-center">
              <span aria-hidden="true" className="relative z-10 h-[15px] w-[15px] flex-none translate-y-[2px] rounded-full border-2 border-surface bg-ch-fg-strong ring-1 ring-ch-line-strong transition-transform group-hover:scale-125 sm:translate-y-0" />
              <span className="w-[6.5rem] flex-none font-mono text-[12px] text-text-muted sm:mt-3 sm:w-auto">{d.at}</span>
              <span className="text-[15px] font-medium text-text-primary underline decoration-transparent underline-offset-4 group-hover:decoration-text-muted sm:mt-0.5 sm:text-[14px]">{d.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

// ---------------------------------------------------------------- 1. the rule

function RuleMoment() {
  return (
    <div className="max-w-5xl">
      <blockquote className="relative pt-8 sm:pt-10">
        <span aria-hidden="true" className="absolute -top-4 left-0 font-serif text-[6rem] leading-none text-text-primary/15 sm:-top-8 sm:text-[8rem]">
          &ldquo;
        </span>
        <p className="relative text-balance font-serif text-[2.1rem] font-medium leading-[1.1] tracking-[-0.02em] text-text-primary sm:text-[3.25rem] lg:text-[4.25rem]">
          Money is always the Money type. Never a float, and never cents in a plain number.
        </p>
      </blockquote>
      <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3 text-[14px] text-text-secondary">
        <span className="flex items-center gap-2">
          <Avatar who="Priya" />
          <span>Priya, in Chat, on Tuesday</span>
        </span>
        <span className="flex items-center gap-2 rounded-full border border-ch-line bg-ch-canvas py-1 pl-1.5 pr-3 text-[13px] text-ch-fg-secondary">
          <Bot size="h-5 w-5" />
          Kept as a team rule for fernway/web and fernway/api
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 2. the plan

const PLAN: { title: string; file: string; why: string; rule?: boolean }[] = [
  { title: "Read refunds from the orders API", file: "api/src/orders/refunds.ts", why: "The endpoint exists. The web app never calls it." },
  { title: "Show each amount with Money", file: "web/src/orders/RefundRow.tsx", why: "Amounts keep the order's currency.", rule: true },
  { title: "List refunds under each order", file: "web/src/orders/OrderHistory.tsx", why: "Under the order total, newest first." },
  { title: "Test a refunded order", file: "web/e2e/order-history.spec.ts", why: "Fails on main, passes with this change." },
];

function PlanMoment() {
  return (
    <div className="relative pt-10 sm:pl-8 sm:pt-12">
      {/* The rule from last week, laid over the plan it shaped. */}
      <div className={`${card} absolute left-0 top-0 z-10 flex max-w-[19rem] items-start gap-2.5 p-3 sm:-rotate-[1.5deg]`}>
        <Avatar who="Priya" size="h-6 w-6 text-[11px]" />
        <p className="text-[13px] leading-snug text-ch-fg-secondary">
          <span className="font-medium text-ch-fg-strong">Team rule</span> from Priya: money is always the Money type.
        </p>
      </div>
      <div className={`${card} overflow-hidden`}>
        <div className="flex items-center gap-2.5 border-b border-ch-line px-5 py-3.5 pt-8 sm:pt-3.5">
          <Bot size="h-6 w-6" />
          <span className="text-[14px] font-medium text-ch-fg-strong">Plan for FWY-318</span>
          <span className="ml-auto font-mono text-[12px] text-ch-fg-subtle">9:14 AM</span>
        </div>
        <ol>
          {PLAN.map((s, n) => (
            <li key={s.title} className={`flex gap-3.5 border-b border-ch-line px-5 py-4 last:border-b-0 ${s.rule ? "bg-ch-done-soft" : ""}`}>
              <span className={`mt-px flex h-6 w-6 flex-none items-center justify-center rounded-full text-[12px] font-semibold ${s.rule ? "bg-ch-done text-ch-fg-inverse" : "bg-ch-control text-ch-fg-secondary"}`}>{n + 1}</span>
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-ch-fg-strong">{s.title}</p>
                <p className={`mt-1 truncate ${mono} text-ch-fg-muted`}>{s.file}</p>
                <p className="mt-1.5 text-[14px] text-ch-fg-secondary">{s.why}</p>
                {s.rule && (
                  <p className="mt-2.5">
                    <Tag tone="done">Follows Priya&apos;s rule</Tag>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 3. Dana's Mac

const TASKS: { title: string; state: "done" | "now" | "next"; took?: string }[] = [
  { title: "Read refunds from the orders API", state: "done", took: "4 min" },
  { title: "Show each amount with Money", state: "now" },
  { title: "List refunds under each order", state: "next" },
  { title: "Test a refunded order", state: "next" },
];

// What Claude Code on the Mac is doing right now, as the run page shows it.
const LOG: { t: string; text: ReactNode; now?: boolean }[] = [
  { t: "9:38", text: <>Read <span className="text-ch-fg">money/Money.ts</span></> },
  { t: "9:39", text: <>Edited <span className="text-ch-fg">orders/RefundRow.tsx</span> <span className="text-ch-good">+18</span> <span className="text-ch-bad">-6</span></> },
  { t: "9:40", text: <>Ran <span className="text-ch-fg">pnpm test orders</span>: 14 passed</> },
  { t: "9:41", text: <>Formatting each amount with <span className="text-ch-fg">Money.format()</span></>, now: true },
];

function Spinner() {
  return (
    <svg viewBox="0 0 16 16" className="spin h-4 w-4 text-ch-accent-solid" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.6" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

// The run caught mid-step: the plan on one side, the Mac's live log on the
// other, and where it runs and on whose plan.
function MachineMoment() {
  return (
    <div className="relative mx-auto max-w-5xl lg:pb-10">
      <div className={`${card} overflow-hidden lg:w-[56%]`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ch-line px-5 py-4">
          <Bot size="h-6 w-6" />
          <span className="text-[15px] font-medium text-ch-fg-strong">FWY-318</span>
          <span className="flex items-center gap-1.5 text-[13px] text-ch-accent">
            <span className="pulse h-2 w-2 rounded-full bg-ch-accent-solid" aria-hidden="true" />
            Coding, step 2 of 4
          </span>
          <span className="ml-auto font-mono text-[12px] text-ch-fg-subtle">9:41 AM</span>
        </div>
        <ol className="px-5 py-2">
          {TASKS.map((t) => (
            <li key={t.title} className={`flex items-center gap-3 py-2.5 text-[15px] ${t.state === "next" ? "text-ch-fg-subtle" : "text-ch-fg"}`}>
              {t.state === "done" ? <Check /> : t.state === "now" ? <Spinner /> : <Ring />}
              <span className={t.state === "now" ? "font-medium text-ch-fg-strong" : ""}>{t.title}</span>
              {t.took && <span className="ml-auto font-mono text-[12px] text-ch-fg-subtle">{t.took}</span>}
              {t.state === "now" && <span className="ml-auto text-[12px] text-ch-accent">now</span>}
            </li>
          ))}
        </ol>
        <div className="grid gap-2 border-t border-ch-line bg-ch-raised px-5 py-3.5 text-[13px] text-ch-fg-secondary sm:grid-cols-2">
          <span className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" className="h-4 w-4 flex-none text-ch-fg-muted" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <rect x="4" y="5" width="16" height="11" rx="1.5" />
              <path d="M2 19h20" strokeLinecap="round" />
            </svg>
            Dana&apos;s MacBook, online
          </span>
          <span className="flex items-center gap-2">
            <Avatar who="Dana" size="h-4 w-4 text-[9px]" />
            Claude Code on Dana&apos;s plan, 41k tokens
          </span>
        </div>
      </div>
      {/* The Mac's live log, laid over the run's right side. */}
      <div className={`${card} relative -mt-3 ml-6 overflow-hidden sm:ml-16 lg:absolute lg:right-0 lg:top-14 lg:mt-0 lg:w-[50%]`}>
        <div className="flex items-center gap-2 border-b border-ch-line px-4 py-2.5 text-[12.5px] text-ch-fg-muted">
          <span>On the Mac, in its own copy of fernway/web</span>
        </div>
        <ol className="px-4 py-3 font-mono text-[12.5px] leading-[1.9] text-ch-fg-muted">
          {LOG.map((l) => (
            <li key={l.t + String(l.now)} className={`flex gap-3 ${l.now ? "text-ch-fg-secondary" : ""}`}>
              <span className="w-9 flex-none text-ch-fg-subtle">{l.t}</span>
              <span className="min-w-0">
                {l.text}
                {l.now && <span className="caret ml-1 inline-block h-[1.05em] w-[7px] translate-y-[2px] bg-ch-accent-solid" aria-hidden="true" />}
              </span>
            </li>
          ))}
        </ol>
        <p className="border-t border-ch-line px-4 py-2.5 text-[12.5px] text-ch-fg-muted">If the Mac sleeps, CoderHelm&apos;s cloud picks it up after 10 minutes.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 4. Sam steers

const CODE = [
  "export function OrderHistory({ orders }) {",
  "  return (",
  "    <ul className=\"orders\">",
  "      {orders.map((order) => (",
  "        <li key={order.id}>",
  "          <OrderRow order={order} />",
  "          <RefundRow refund={order.refund} />",
  "        </li>",
  "      ))}",
  "    </ul>",
  "  );",
  "}",
];

function SteerMoment() {
  return (
    <div className="relative mx-auto max-w-5xl">
      {/* Sam's editor behind, the CoderHelm panel open in front of it. */}
      <div aria-hidden="true" className={`${card} absolute inset-y-8 left-0 hidden w-[56%] overflow-hidden lg:block`}>
        <div className="border-b border-ch-line bg-ch-raised px-4 py-2.5 font-mono text-[12.5px] text-ch-fg-muted">web/src/orders/OrderHistory.tsx</div>
        <pre className="py-3 font-mono text-[12.5px] leading-[1.8] text-ch-fg-subtle">
          {CODE.map((l, n) => (
            <div key={n} className={`px-4 ${n === 6 ? "bg-ch-accent-soft text-ch-fg-secondary" : ""}`}>
              <span className="mr-4 inline-block w-4 text-right text-ch-line-strong">{n + 12}</span>
              {l}
            </div>
          ))}
        </pre>
      </div>
      <div className="lg:ml-[40%]">
        <SteerPanel />
      </div>
    </div>
  );
}

function SteerPanel() {
  return (
    <div className={`${card} relative w-full overflow-hidden`}>
      <div className="flex items-center gap-2 border-b border-ch-line bg-ch-raised px-4 py-2.5 text-[12.5px] text-ch-fg-muted">
        <Bot size="h-4 w-4" />
        <span>CoderHelm, in Sam&apos;s editor</span>
      </div>
      <div className="grid gap-5 px-5 py-6 sm:px-7">
        <div className="flex gap-3">
          <Avatar who="Sam" />
          <div className="min-w-0">
            <p className="text-[13px] text-ch-fg-muted">
              <span className="font-medium text-ch-fg-strong">Sam</span> to the run on FWY-318 <span className="font-mono text-ch-fg-subtle">10:05 AM</span>
            </p>
            <p className="mt-1.5 rounded-2xl rounded-tl-sm bg-ch-control px-4 py-2.5 text-[16px] leading-relaxed text-ch-fg">
              Refunds can be partial. Show each one with its own date, not only the total.
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          <Bot />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] text-ch-fg-muted">
              <span className="font-medium text-ch-fg-strong">CoderHelm</span> <span className="font-mono text-ch-fg-subtle">10:05 AM</span>
            </p>
            <p className="mt-1.5 text-[16px] leading-relaxed text-ch-fg">Got it. Step 3 now lists every refund, from the next step on.</p>
            <div className="mt-3 rounded-lg border border-ch-line px-4 py-3 text-[14px]">
              <p className="text-ch-fg-subtle line-through decoration-ch-fg-subtle/60">3. List refunds under each order</p>
              <p className="mt-1 text-ch-fg-strong">
                <span className="mr-1.5 rounded bg-ch-good-soft px-1.5 py-px text-[12px] font-medium text-ch-good">Changed</span>
                3. List each refund, full or partial, with its date
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 5. the review

const DIFF: [" " | "-" | "+", string][] = [
  [" ", "export function getRefunds(orderId) {"],
  ["-", "  const one = db.refunds.findOne({ orderId });"],
  ["-", "  return one ? [one] : [];"],
  ["+", "  return db.refunds.findMany({ orderId });"],
  [" ", "}"],
];

function ReviewMoment() {
  return (
    <div className="relative mx-auto max-w-5xl pb-2 lg:pb-24">
      <div className={`${card} overflow-hidden lg:w-[58%]`}>
        <div className="flex items-center gap-2 border-b border-ch-line bg-ch-raised px-4 py-2.5">
          <span className={`${mono} text-ch-fg-secondary`}>api/src/orders/refunds.ts</span>
          <span className="ml-auto text-[12px] text-ch-fg-subtle">in this pull request</span>
        </div>
        <pre className="overflow-x-auto py-3 font-mono text-[12px] leading-[1.75] sm:text-[13px]">
          {DIFF.map(([k, line], n) => (
            <div key={n} className={`px-4 ${k === "-" ? "bg-ch-bad-soft text-ch-bad" : k === "+" ? "bg-ch-good-soft text-ch-good" : "text-ch-fg-secondary"}`}>
              <span aria-hidden="true" className="mr-3 inline-block w-2 select-none opacity-70">{k}</span>
              {line}
            </div>
          ))}
        </pre>
      </div>
      <div className={`${card} relative -mt-2 ml-4 overflow-hidden border-ch-bad-line sm:ml-12 lg:absolute lg:right-0 lg:top-24 lg:mt-0 lg:w-[52%]`}>
        <div className="flex flex-wrap items-center gap-2 border-b border-ch-line px-5 py-3">
          <Bot size="h-6 w-6" />
          <span className="text-[14px] font-medium text-ch-fg-strong">Review</span>
          <Tag tone="bad">Blocks the merge</Tag>
          <span className="ml-auto font-mono text-[12px] text-ch-fg-subtle">11:40 AM</span>
        </div>
        <div className="px-5 py-4">
          <p className={`${mono} text-ch-fg-muted`}>api/src/emails/refund-receipt.ts:42</p>
          <p className="mt-2 text-[16px] font-medium leading-snug text-ch-fg-strong">A partial refund&apos;s receipt would show only the first refund.</p>
          <p className="mt-2 text-[14px] leading-relaxed text-ch-fg-secondary">
            <span className="font-medium text-ch-fg-strong">Why:</span> an order can now have several refunds, and the receipt still reads <code className="font-mono text-[13px]">getRefunds(id)[0]</code>. This file is not in the pull request.
          </p>
          <p className="mt-2 text-[14px] leading-relaxed text-ch-fg-secondary">
            <span className="font-medium text-ch-fg-strong">Fix:</span> send one receipt line per refund.
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 6. merged

const STAGES: { at: string; tone: "bad" | "accent" | "good" | "done"; label: string; text: string }[] = [
  { at: "12:10 PM", tone: "bad", label: "Lint failed", text: "CoderHelm pushed a fix. Every check passes." },
  { at: "12:40 PM", tone: "accent", label: "Sam's comment", text: "Answered on RefundRow.tsx, with a commit." },
  { at: "12:58 PM", tone: "good", label: "Approved by Sam", text: "Nothing left to ask for." },
  { at: "1:02 PM", tone: "done", label: "Merged by Dana", text: "Into main. FWY-318 moves to Done." },
];
const DOT = { bad: "bg-ch-bad-solid", accent: "bg-ch-accent-solid", good: "bg-ch-good-solid", done: "bg-ch-done" } as const;

function MergeMoment() {
  const states: { tone: "bad" | "warn" | "good" | "done"; label: string }[] = [
    { tone: "bad", label: "Check failed" },
    { tone: "warn", label: "Waiting on Sam" },
    { tone: "good", label: "Ready to merge" },
    { tone: "done", label: "Merged by Dana" },
  ];
  return (
    <div className="seq mx-auto max-w-4xl">
      <div className={`${card} flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-5 sm:px-6`}>
        <svg viewBox="0 0 16 16" className="h-5 w-5 flex-none text-ch-done" fill="currentColor" aria-hidden="true">
          <path d="M5 3.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm0 2.122a2.25 2.25 0 1 0-1.5 0v.878A2.25 2.25 0 0 0 5.75 8.5h1.5v2.128a2.251 2.251 0 1 0 1.5 0V8.5h1.5a2.25 2.25 0 0 0 2.25-2.25v-.878a2.25 2.25 0 1 0-1.5 0v.878a.75.75 0 0 1-.75.75h-4.5A.75.75 0 0 1 5 6.25v-.878Zm3.75 7.378a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm3-8.75a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
        </svg>
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-medium text-ch-fg-strong">Show refunds in the order history</p>
          <p className={`mt-0.5 ${mono} text-ch-fg-muted`}>fernway/web #412 · FWY-318</p>
        </div>
        <span className="flex w-full items-center gap-3 pl-9 text-[13px] text-ch-fg-muted sm:w-auto sm:pl-0">
          <span className="flex items-center gap-1" title="Checks">
            {["lint", "unit", "e2e", "build"].map((c, n) => (
              <span key={c} className="grid">
                <span className={`[grid-area:1/1] ${c === "lint" ? "when-waiting" : "hidden"}`} style={i(1)}>
                  <svg viewBox="0 0 16 16" className="h-4 w-4 text-ch-bad-solid" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="7.25" fill="currentColor" opacity="0.14" /><path d="M5.5 5.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                </span>
                <span className={`[grid-area:1/1] ${c === "lint" ? "when-done" : ""}`} style={c === "lint" ? i(1) : i(n)}>
                  <Check />
                </span>
              </span>
            ))}
          </span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <Avatar who="Sam" size="h-5 w-5 text-[10px]" />
            Sam
          </span>
        </span>
        <span className="grid justify-items-start pl-9 sm:justify-items-end sm:pl-0">
          {/* Each state shows at its step and hides at the next: the
              outer span hides, the inner one shows (one animation each). */}
          {states.map((st, n) => (
            <span key={st.label} className={`[grid-area:1/1] ${n < states.length - 1 ? "hide-at" : ""}`} style={i(n + 1)}>
              <span className={`inline-block ${n > 0 ? "show-at" : ""}`} style={i(n)}>
                <Tag tone={st.tone}>{st.label}</Tag>
              </span>
            </span>
          ))}
        </span>
      </div>
      <ol className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4">
        {STAGES.map((st, n) => (
          <li key={st.at} className="show-at" style={i(n)}>
            <span aria-hidden="true" className={`block h-px ${n === STAGES.length - 1 ? "bg-text-primary" : "bg-ch-line-strong"}`} />
            <p className="mt-3 font-mono text-[12px] text-text-muted">{st.at}</p>
            <p className="mt-1 flex items-center gap-2 text-[15px] font-medium text-text-primary">
              <span aria-hidden="true" className={`h-1.5 w-1.5 flex-none rounded-full ${DOT[st.tone]}`} />
              {st.label}
            </p>
            <p className="mt-1 text-[14px] leading-relaxed text-text-secondary">{st.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------- 7. the night

function NightMoment() {
  const rows: { at: string; ampm: string; body: ReactNode; gap?: string }[] = [
    {
      at: "2:14",
      ampm: "AM",
      body: (
        <div className={`${card} p-4`}>
          <p className="flex flex-wrap items-center gap-2">
            <Tag tone="bad">Alarm</Tag>
            <span className={`${mono} text-ch-fg-secondary`}>refunds-webhook</span>
          </p>
          <p className="mt-2 text-[15px] text-ch-fg-strong">Server errors on refunds went above 2 percent.</p>
        </div>
      ),
    },
    {
      at: "2:19",
      ampm: "AM",
      body: (
        <div className={`${card} p-4`}>
          <p className="text-[13px] font-medium text-ch-fg-muted">Likely cause</p>
          <p className="mt-1.5 text-[15px] leading-relaxed text-ch-fg-strong">
            Yesterday&apos;s #409 lowered the payments timeout to 2 seconds. Refunds from the bank take longer.
          </p>
        </div>
      ),
    },
    {
      at: "2:41",
      ampm: "AM",
      gap: "Leo sleeps. The fix waits for him with its reasons.",
      body: (
        <div className={`${card} p-4`}>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Bot size="h-6 w-6" />
            <span className="text-[15px] text-ch-fg-strong">Fix pull request #415</span>
            <span className="sm:ml-auto">
              <Tag tone="good">Checks pass</Tag>
            </span>
          </p>
          <p className="mt-2 text-[14px] text-ch-fg-secondary">Refunds wait 10 seconds again, with a test.</p>
        </div>
      ),
    },
    {
      at: "7:30",
      ampm: "AM",
      body: (
        <div className={`${card} flex flex-wrap items-center gap-3 p-4`}>
          <span className="flex items-center gap-3">
            <Avatar who="Leo" />
            <span className="text-[15px] text-ch-fg-strong">Leo, on call, approves it.</span>
          </span>
          <span className="sm:ml-auto">
            <Tag tone="done">Merged 7:34 AM</Tag>
          </span>
        </div>
      ),
    },
  ];
  // The hours set large down the left, like a clock read in the dark; the
  // long quiet stretch before morning is drawn as a dotted gap.
  return (
    <ol className="mx-auto grid max-w-3xl">
      {rows.map((r) => (
        <li key={r.at} className="grid grid-cols-[4.5rem_1fr] gap-x-5 sm:grid-cols-[7rem_1fr] sm:gap-x-8">
          <span className="pt-2 text-right font-serif text-[2rem] leading-none tracking-[-0.02em] text-text-primary sm:text-[2.75rem]">
            {r.at}
            <span className="ml-1 align-top font-sans text-[11px] tracking-normal text-text-muted">{r.ampm}</span>
          </span>
          <div className="min-w-0 pb-4">{r.body}</div>
          {r.gap && (
            <>
              <span aria-hidden="true" className="flex justify-end pr-6 sm:pr-10">
                <span className="h-28 border-l-2 border-dotted border-ch-line-strong" />
              </span>
              <p className="self-center pb-4 text-[14px] italic text-text-muted">{r.gap}</p>
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------- the rest of the board

export function MiniSprint() {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-ch-line bg-ch-canvas px-3.5 py-3 text-[13px]">
      <span className={`${mono} text-ch-fg-muted`}>FWY-322</span>
      <span className="min-w-0 flex-1 truncate text-ch-fg">Saved cards at checkout</span>
      <span className="flex items-center gap-1.5 text-ch-fg-secondary">
        <Avatar who="Ana" size="h-5 w-5 text-[10px]" />
        <span className="hidden sm:inline">waits on Ana</span>
      </span>
      <Tag tone="warn">Stuck 2 days</Tag>
    </div>
  );
}

export function MiniSecurity() {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-ch-line bg-ch-canvas px-3.5 py-3 text-[13px]">
      <Bot size="h-5 w-5" />
      <span className="min-w-0 flex-1 truncate text-ch-fg">Bump undici from 6.19.2 to 6.21.1</span>
      <Tag tone="good">Checks pass</Tag>
    </div>
  );
}

export function MiniProject() {
  return (
    <div className="rounded-lg border border-ch-line bg-ch-canvas px-3.5 py-3 text-[13px]">
      <div className="flex items-center justify-between gap-3">
        <span className="truncate text-ch-fg">Saved addresses at checkout</span>
        <span className="flex-none text-ch-fg-muted">7 of 12 merged</span>
      </div>
      <div className="mt-2.5 flex gap-1" aria-hidden="true">
        {Array.from({ length: 12 }, (_, n) => (
          <span key={n} className={`h-1.5 flex-1 rounded-full ${n < 7 ? "bg-ch-done" : n < 9 ? "bg-ch-accent-line" : "bg-ch-control"}`} />
        ))}
      </div>
    </div>
  );
}

export function MiniChat() {
  return (
    <div className="grid gap-2 rounded-lg border border-ch-line bg-ch-canvas px-3.5 py-3 text-[13px]">
      <p className="justify-self-end rounded-xl rounded-tr-sm bg-ch-control px-3 py-1.5 text-ch-fg">Where does a refund get its currency?</p>
      <p className="text-ch-fg-secondary">
        From its order. <span className={`${mono} text-ch-accent`}>refunds.ts:18</span>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- lookup

const MOMENTS: Record<MomentId, () => ReactNode> = {
  homeRule: RuleMoment,
  homePlan: PlanMoment,
  homeMachine: MachineMoment,
  homeSteer: SteerMoment,
  homeReview: ReviewMoment,
  homeMerge: MergeMoment,
  homeNight: NightMoment,
};

// A moment with its caption for screen readers and the Markdown twin; the
// section's own words say the same thing to people who see it.
export function Moment({ id, caption }: { id: MomentId; caption: string }) {
  const Body = MOMENTS[id];
  return (
    <figure className="min-w-0">
      <Body />
      <figcaption className="sr-only">{caption}</figcaption>
    </figure>
  );
}
