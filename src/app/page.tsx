import Link from "next/link";
import type { Block, Section } from "@/content/types";
import { SITE, pageBySlug } from "@/content/site";
import { PRICING_LIVE } from "@/content/flags";
import { pageMetadata } from "@/lib/seo";
import { Shell } from "@/components/PageView";
import { Inline } from "@/components/Md";
import { DayStrip, HeroTicket, MiniChat, MiniProject, MiniSecurity, MiniSprint, Moment } from "@/components/home/Moments";

const page = pageBySlug("")!;

export const metadata = pageMetadata(page);

// One ticket's day at Fernway, an invented online shop. The words live in
// src/content/site.ts (so the Markdown twin and llms.txt say the same); the
// pictures are drawn in components/home/Moments.tsx. Each section moves the
// clock on, and no two sections in a row share a layout:
// hero (split) · rule (one big line) · plan (side by side) · Dana's Mac
// (full-width band) · steer (narrow column) · review (two pieces overlapping)
// · merged (one wide row) · the night (a timeline) · the rest (uneven cards)
// · AWS (a quiet band) · start (centered).

function first<T extends Block["type"]>(s: Section, type: T): Extract<Block, { type: T }> | undefined {
  return s.blocks.find((x): x is Extract<Block, { type: T }> => x.type === type);
}

const sec = (id: string) => page.sections.find((s) => s.id === id)!;

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const primary = "inline-flex items-center justify-center rounded-md bg-text-primary px-5 py-2.5 text-[15px] font-medium text-surface transition-opacity hover:opacity-85";
const secondary = "inline-flex items-center justify-center rounded-md border border-text-primary/25 px-5 py-2.5 text-[15px] font-medium text-text-primary transition-colors hover:border-text-primary hover:bg-surface-raised";
const quiet = "inline-flex items-center text-[15px] font-medium text-text-primary underline decoration-text-muted/50 underline-offset-[6px] hover:decoration-text-primary";
const h2 = "text-balance font-serif text-[2rem] font-medium leading-[1.1] tracking-[-0.01em] sm:text-[2.5rem]";
const body = "text-[17px] leading-relaxed text-text-secondary";

function GoLink({ href, children, className = quiet }: { href: string; children: React.ReactNode; className?: string }) {
  return href.startsWith("/") ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

// A section's heading, its words and its one link, laid out by the caller.
function Words({ s, className = "", center = false }: { s: Section; className?: string; center?: boolean }) {
  const text = first(s, "p");
  const links = first(s, "actions")?.items ?? [];
  return (
    <div className={`${center ? "mx-auto text-center" : ""} ${className}`}>
      <h2 id={`${s.id}-h`} className={`${h2} ${center ? "mx-auto" : ""} max-w-[22ch]`}>
        {s.heading}
      </h2>
      {text && (
        <p className={`mt-4 max-w-xl ${body} ${center ? "mx-auto" : ""}`}>
          <Inline text={text.text} />
        </p>
      )}
      {links.length > 0 && (
        <p className={`mt-6 flex flex-wrap gap-3 ${center ? "justify-center" : ""}`}>
          {links.map((l, n) =>
            l.href === SITE.appUrl ? (
              <GoLink key={l.href} href={l.href} className={primary}>
                {l.label}
              </GoLink>
            ) : (
              <GoLink key={l.href} href={l.href} className={n > 0 ? secondary : quiet}>
                {l.label}
              </GoLink>
            ),
          )}
        </p>
      )}
    </div>
  );
}

function moment(s: Section) {
  const m = first(s, "moment")!;
  return <Moment id={m.id} caption={m.caption} />;
}

// `layout` names the section's shape; e2e/landing.spec.ts checks that no two
// sections in a row share one.
function Part({ s, layout, className = "", children }: { s: Section; layout: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={s.id} aria-labelledby={`${s.id}-h`} data-layout={layout} className={`scroll-mt-20 ${className}`}>
      {children}
    </section>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-h" data-layout="hero" className="overflow-hidden">
      <div className={`${wrap} pt-12 sm:pt-20 lg:pt-24`}>
        <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <div>
            <h1 id="hero-h" className="max-w-[16ch] text-balance font-serif text-[2.6rem] font-medium leading-[1.04] tracking-[-0.02em] sm:text-[3.5rem] lg:text-[4rem]">
              {page.h1}
            </h1>
            <p className="mt-6 max-w-lg text-[18px] leading-relaxed text-text-secondary sm:text-[19px]">
              <Inline text={page.lede} />
            </p>
            <div className="mt-8 grid gap-3 sm:flex sm:flex-wrap sm:items-center">
              <a href={SITE.appUrl} className={primary}>
                Get started
              </a>
              <a href={SITE.docsUrl} className={secondary}>
                Read the docs
              </a>
            </div>
            {!PRICING_LIVE && <p className="mt-5 text-[15px] text-text-muted">Free for now</p>}
          </div>
          <HeroTicket />
        </div>
        <div className="mt-16 border-t border-line pb-16 pt-8 sm:mt-20 lg:pb-20">
          <p className="mb-6 text-[14px] text-text-muted sm:mb-8 sm:text-center">One ticket&apos;s day at Fernway, an online shop</p>
          <DayStrip />
        </div>
      </div>
    </section>
  );
}

// The rest of the week as a list of days, each a line: when, what, and a
// small piece of it. A list, not a grid of cards, so it reads as time going on.
const WEEK = ["Thursday", "Friday", "Next Monday", "Any time"];

function TheRest() {
  const s = sec("more");
  const cards = first(s, "cards")!.items;
  const minis = [MiniSprint, MiniSecurity, MiniProject, MiniChat];
  return (
    <Part s={s} layout="week" className="border-t border-line">
      <div className={`${wrap} py-20 lg:py-28`}>
        <h2 id="more-h" className={`${h2} max-w-[24ch]`}>
          {s.heading}
        </h2>
        <ul className="mt-12 border-t border-line">
          {cards.map((c, n) => {
            const Mini = minis[n];
            return (
              <li key={c.title} className="group relative grid min-w-0 gap-x-10 gap-y-3 border-b border-line py-7 lg:grid-cols-[9rem_1fr_28rem] lg:items-center">
                <p className="font-serif text-[20px] text-text-muted">{WEEK[n]}</p>
                <div className="min-w-0">
                  <h3 className="text-[19px] font-semibold text-text-primary">
                    <Link href={c.href!} className="underline decoration-transparent underline-offset-4 after:absolute after:inset-0 group-hover:decoration-text-muted">
                      {c.title}
                    </Link>
                  </h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-text-secondary">{c.text}</p>
                </div>
                <div className="min-w-0">
                  <Mini />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Part>
  );
}

export default function Home() {
  return (
    <Shell page={page}>
      <Hero />

      {/* Last Tuesday: one rule, set large like something a person said, then what it means. */}
      <Part s={sec("rule")} layout="quote" className="border-t border-line bg-surface-raised">
        <div className={`${wrap} py-20 lg:py-28`}>
          {moment(sec("rule"))}
          <div className="mt-14 grid gap-6 border-t border-line pt-10 lg:mt-16 lg:grid-cols-[1fr_1fr] lg:gap-16">
            <h2 id="rule-h" className={`${h2} max-w-[20ch]`}>{sec("rule").heading}</h2>
            <div className="lg:pt-2">
              <p className={`${body} max-w-md`}>{first(sec("rule"), "p")!.text}</p>
              <p className="mt-5">
                <GoLink href={first(sec("rule"), "actions")!.items[0].href}>{first(sec("rule"), "actions")!.items[0].label}</GoLink>
              </p>
            </div>
          </div>
        </div>
      </Part>

      {/* 9:14: the plan, text beside it. */}
      <Part s={sec("plan")} layout="side-by-side">
        <div className={`${wrap} grid items-center gap-12 py-20 lg:grid-cols-[0.85fr_1fr] lg:gap-20 lg:py-28`}>
          <Words s={sec("plan")} />
          {moment(sec("plan"))}
        </div>
      </Part>

      {/* 9:20: Dana's Mac, a full-width band, the moment centered. */}
      <Part s={sec("machine")} layout="band" className="border-y border-line bg-surface-raised">
        <div className={`${wrap} py-20 lg:py-28`}>
          <Words s={sec("machine")} center />
          <div className="mt-12">{moment(sec("machine"))}</div>
        </div>
      </Part>

      {/* 10:05: a conversation in a narrow column, words under it. */}
      <Part s={sec("steer")} layout="conversation">
        <div className={`${wrap} py-20 lg:py-28`}>
          {moment(sec("steer"))}
          <Words s={sec("steer")} className="mt-12 lg:ml-[40%] lg:mt-14" />
        </div>
      </Part>

      {/* 11:40: the diff and the finding laid over it. */}
      <Part s={sec("review")} layout="overlap" className="border-t border-line">
        <div className={`${wrap} py-20 lg:py-28`}>
          <Words s={sec("review")} className="lg:ml-[42%]" />
          <div className="mt-12">{moment(sec("review"))}</div>
        </div>
      </Part>

      {/* 1:02: one pull request turning green, the heading over it. */}
      <Part s={sec("merge")} layout="row" className="border-t border-line">
        <div className={`${wrap} py-20 lg:py-28`}>
          <div className="mx-auto max-w-4xl">
            <Words s={sec("merge")} />
          </div>
          <div className="mt-10">{moment(sec("merge"))}</div>
        </div>
      </Part>

      {/* 2:14 at night: the hours down a rail, words to the side. */}
      <Part s={sec("night")} layout="timeline" className="border-y border-line bg-surface-raised">
        <div className={`${wrap} grid gap-12 py-20 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:py-28`}>
          <Words s={sec("night")} className="lg:sticky lg:top-28 lg:self-start" />
          {moment(sec("night"))}
        </div>
      </Part>

      <TheRest />

      {/* AWS: short on purpose. */}
      <Part s={sec("self-host")} layout="plain-band" className="border-t border-line bg-panel">
        <div className={`${wrap} grid gap-6 py-16 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-16 lg:py-20`}>
          <h2 id="self-host-h" className={`${h2} max-w-[18ch]`}>{sec("self-host").heading}</h2>
          <div>
            <p className={`${body} max-w-md`}>{first(sec("self-host"), "p")!.text}</p>
            <p className="mt-5">
              <GoLink href={first(sec("self-host"), "actions")!.items[0].href}>{first(sec("self-host"), "actions")!.items[0].label}</GoLink>
            </p>
          </div>
        </div>
      </Part>

      <Part s={sec("start")} layout="close" className="border-t border-line">
        <div className={`${wrap} py-24 lg:py-32`}>
          <Words s={sec("start")} center />
        </div>
      </Part>
    </Shell>
  );
}
