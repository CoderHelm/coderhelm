import Link from "next/link";
import type { Block, Section } from "@/content/types";
import { SITE, pageBySlug } from "@/content/site";
import { pageMetadata } from "@/lib/seo";
import { Shell } from "@/components/PageView";
import { Inline } from "@/components/Md";
import { fadeClass, ProductShot, SHOT_FRAME } from "@/components/ProductShot";

const page = pageBySlug("")!;

export const metadata = pageMetadata(page);

// The words live in src/content/site.ts, so the Markdown twin, llms.txt and
// this page say the same thing. Every section has one shape: a heading, at
// most two short sentences and one link, then the product itself.

function first<T extends Block["type"]>(s: Section, type: T): Extract<Block, { type: T }> | undefined {
  return s.blocks.find((x): x is Extract<Block, { type: T }> => x.type === type);
}

// Every section, the nav and the footer share one container.
const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const wide = "(min-width: 1152px) 1104px, calc(100vw - 2rem)";

const primary = "inline-flex items-center justify-center rounded-md bg-text-primary px-5 py-2.5 text-[15px] font-medium text-surface transition-opacity hover:opacity-85";
const secondary = "inline-flex items-center justify-center rounded-md border border-text-primary/25 px-5 py-2.5 text-[15px] font-medium text-text-primary transition-colors hover:border-text-primary hover:bg-surface-raised";
const quiet = "inline-flex items-center text-[15px] font-medium text-text-primary underline decoration-text-muted/50 underline-offset-[6px] hover:decoration-text-primary";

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

// The headline, one sentence and two buttons, then the product itself.
function Hero() {
  return (
    <section aria-labelledby="hero-h">
      <div className={`${wrap} pb-16 pt-14 sm:pt-20 lg:pb-24 lg:pt-24`}>
        <h1 id="hero-h" className="max-w-[20ch] text-balance font-serif text-[2.5rem] font-medium leading-[1.05] tracking-[-0.02em] sm:text-[3.25rem] lg:text-[3.75rem]">
          {page.h1}
        </h1>
        <p className="mt-6 max-w-xl text-[18px] leading-relaxed text-text-secondary sm:text-[19px]">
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
        <div className={`mt-14 lg:mt-16 ${SHOT_FRAME}`}>
          <ProductShot id="homeHero" sizes={wide} priority />
        </div>
      </div>
    </section>
  );
}

// A heading and its words on the left, the link under them, the screen below
// across the full width. A section with no screen is words and a link only.
function Part({ s, band = false }: { s: Section; band?: boolean }) {
  const text = first(s, "p");
  const link = first(s, "actions")?.items[0];
  const shot = first(s, "shot");
  const isStart = link?.href === SITE.appUrl;
  return (
    <section id={s.id} aria-labelledby={`${s.id}-h`} className={`scroll-mt-20 border-t border-line ${band ? "bg-panel" : ""}`}>
      <div className={`${wrap} py-20 lg:py-28`}>
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr] lg:items-start lg:gap-16">
          <h2 id={`${s.id}-h`} className="max-w-[22ch] text-balance font-serif text-[2rem] font-medium leading-[1.1] tracking-[-0.01em] sm:text-[2.5rem]">
            {s.heading}
          </h2>
          <div className="lg:pt-2">
            {text && (
              <p className="max-w-lg text-[17px] leading-relaxed text-text-secondary">
                <Inline text={text.text} />
              </p>
            )}
            {link && (
              <p className="mt-5">
                <GoLink href={link.href} className={isStart ? primary : quiet}>
                  {link.label}
                </GoLink>
              </p>
            )}
          </div>
        </div>
        {shot && (
          <div className={`mt-12 lg:mt-14 ${SHOT_FRAME}`}>
            <div className={fadeClass(shot.shot)}>
              <ProductShot id={shot.shot} sizes={wide} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <Shell page={page}>
      <Hero />
      {page.sections.map((s) => (
        <Part key={s.id} s={s} band={s.id === "self-host"} />
      ))}
    </Shell>
  );
}
