import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/content/site";
import { PRICING_LIVE } from "@/content/flags";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { LostCrew } from "@/components/LostCrew";
import { MissedPath } from "@/components/MissedPath";

// The page for any address the site does not have. The build writes it to
// out/404.html and scripts/postbuild.mjs copies it to out/errors/404.html,
// which CloudFront serves with a 404 status for every unknown page
// (infra/lib/frontend-stack.ts). It shares the header, the footer and the
// cookie card with every other page.
export const metadata: Metadata = {
  title: "Page not found",
  description: "There is no page at this address. Start from the home page or the docs.",
  // The layout lets search engines index every page; never this one.
  robots: { index: false, follow: true },
};

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const primary = "inline-flex items-center rounded-md bg-text-primary px-5 py-2.5 text-[15px] font-medium text-surface transition-opacity hover:opacity-85";
const quiet = "inline-flex items-center text-[15px] font-medium text-text-primary underline decoration-text-muted/50 underline-offset-[6px] hover:decoration-text-primary";

// Where people who land here usually meant to go.
const NEXT: { label: string; text: string; href: string }[] = [
  { label: "Home", text: "What CoderHelm does, from ticket to release.", href: "/" },
  { label: "Docs", text: "Setup, every feature and the API.", href: SITE.docsUrl },
  ...(PRICING_LIVE
    ? [{ label: "Pricing", text: "What it costs, hosted or in your own AWS account.", href: "/pricing/" }]
    : [{ label: "Large projects", text: "Bigger projects, planned and carried out in order.", href: "/voyages/" }]),
  { label: "Sign in", text: "Open your team's dashboard.", href: SITE.appUrl },
  { label: "Code review", text: "How CoderHelm reviews your team's pull requests.", href: "/reviewer/" },
  { label: "Security fixes", text: "Vulnerability alerts turned into fixes a person approves.", href: "/security-fixes/" },
  { label: "Chat", text: "Ask about your code and documents.", href: "/chat/" },
  { label: "Self-host", text: "Run CoderHelm in your own AWS account.", href: "/self-host/" },
];

function Go({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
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

export default function NotFound() {
  return (
    <>
      <Nav />
      <main id="main">
        <section aria-labelledby="lost-h">
          <div className={`${wrap} grid items-center gap-10 pb-16 pt-12 sm:pt-16 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:pb-24 lg:pt-20`}>
            <div>
              <p className="font-mono text-[13px] text-text-muted">404 · Page not found</p>
              <h1 id="lost-h" className="mt-4 max-w-[16ch] text-balance font-serif text-[2.35rem] font-medium leading-[1.06] tracking-[-0.02em] sm:text-5xl xl:text-[3.3rem]">
                This page wandered off.
              </h1>
              <p className="mt-6 max-w-md text-[17px] leading-relaxed text-text-secondary sm:text-[18px]">
                The link may be old or mistyped.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
                <Link href="/" className={primary}>
                  Back to home
                </Link>
                <a href={SITE.docsUrl} className={quiet}>
                  Read the docs
                </a>
              </div>
            </div>
            <LostCrew
              caption={
                <>
                  <MissedPath />
                  <span className="flex-none">404</span>
                </>
              }
            />
          </div>
        </section>

        <section aria-labelledby="next-h" className="border-t border-line">
          <div className={`${wrap} grid gap-10 py-16 lg:grid-cols-[1fr_1.6fr] lg:gap-16 lg:py-24`}>
            <h2 id="next-h" className="text-balance font-serif text-[2rem] font-medium leading-[1.1] tracking-[-0.01em] sm:text-[2.5rem]">
              Where to next
            </h2>
            <ul className="grid gap-x-10 sm:grid-cols-2">
              {NEXT.map((n) => (
                <li key={n.label} className="border-b border-line">
                  <Go href={n.href} className="group block py-4">
                    <span className="text-[16px] font-medium text-text-primary underline decoration-transparent underline-offset-[6px] transition-colors group-hover:decoration-text-primary">
                      {n.label}
                    </span>
                    <span className="mt-1 block text-[15px] leading-relaxed text-text-secondary">{n.text}</span>
                  </Go>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
