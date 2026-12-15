import Link from "next/link";
import { SITE, featureMenu, featuredPage, menuLines, navPages } from "@/content/site";
import { Logo } from "./Logo";
import { MenuCloser } from "./MenuCloser";

// Server rendered. The Product menu and the phone menu are <details>
// elements, so the nav works with no JavaScript at all; MenuCloser adds Escape
// and a press outside to close them. Each page renders its own Nav (keyed by
// page), so an open menu closes on the next page. The summaries are not
// selectable: quick repeated clicks on one count as a triple click, which
// selects the whole <details> block, the open panel's links included.
//
// The desktop row: the Product menu, a few plain links and Docs on the left,
// Sign in and Get started on the right, every item the same size with one gap.
const linkClass = "whitespace-nowrap text-sm text-text-secondary transition-colors hover:text-text-primary";

export default function Nav() {
  const links = navPages();
  const groups = featureMenu();
  const featured = featuredPage();
  // Two columns of groups: Write and review with Control, then In production
  // with Context.
  const columns = [
    [groups[0], groups[3]],
    [groups[1], groups[2]],
  ];
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-surface/95">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:rounded focus:bg-text-primary focus:px-3 focus:py-1.5 focus:text-sm focus:text-surface">
        Skip to content
      </a>
      <nav aria-label="Main" className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 rounded text-[15px] font-semibold" aria-label={`${SITE.name} home`}>
          <Logo />
          <span>{SITE.name}</span>
        </Link>

        <ul className="ml-10 hidden items-center gap-7 lg:flex">
          <li>
            <details data-menu className="group relative">
              <summary className={`flex cursor-pointer select-none list-none items-center gap-1 group-open:text-text-primary [&::-webkit-details-marker]:hidden ${linkClass}`}>
                Product
                <svg className="h-3.5 w-3.5 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <div className="absolute -left-4 top-full mt-4 w-[720px] rounded-xl border border-line bg-panel p-3 shadow-[0_12px_32px_-16px_rgba(24,24,27,0.25)]">
                <Link href={featured.path} className="block rounded-lg bg-surface-raised px-4 py-3 transition-colors hover:bg-line/60">
                  <span className="block text-sm font-medium text-text-primary">{featured.navLabel}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-text-secondary">{menuLines[featured.slug]}</span>
                </Link>
                <div className="mt-2 grid grid-cols-2 gap-x-6 px-4 pb-2">
                  {columns.map((col, i) => (
                    <div key={i}>
                      {col.map((g) => (
                        <div key={g.title} className="mt-4">
                          <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{g.title}</p>
                          <ul className="mt-2 grid gap-2.5">
                            {g.pages.map((p) => (
                              <li key={p.slug}>
                                <Link href={p.path} className="group/item block">
                                  <span className="block text-sm text-text-primary group-hover/item:text-accent-text">{p.navLabel}</span>
                                  <span className="block text-[13px] leading-snug text-text-muted">{menuLines[p.slug]}</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </details>
          </li>
          {links.map((p) => (
            <li key={p.slug}>
              <Link href={p.path} className={linkClass}>
                {p.navLabel}
              </Link>
            </li>
          ))}
          <li>
            <a href={SITE.docsUrl} className={linkClass}>
              Docs
            </a>
          </li>
        </ul>

        <div className="ml-auto hidden items-center gap-7 lg:flex">
          <a href={SITE.appUrl} className={linkClass}>
            Sign in
          </a>
          <a href={SITE.appUrl} className="whitespace-nowrap rounded-md bg-text-primary px-3.5 py-1.5 text-sm font-medium text-surface transition-opacity hover:opacity-85">
            Get started
          </a>
        </div>

        <details data-menu className="group relative ml-auto lg:hidden">
          <summary className="flex h-10 w-10 cursor-pointer select-none list-none items-center justify-center rounded-md text-text-secondary hover:text-text-primary [&::-webkit-details-marker]:hidden" aria-label="Menu">
            <svg className="h-5 w-5 group-open:hidden" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeWidth={2} d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            <svg className="hidden h-5 w-5 group-open:block" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </summary>
          <div className="fixed inset-x-0 top-14 max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-line bg-surface px-4 pb-6 pt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-text-muted">Product</p>
            <Link href={featured.path} className="mt-2 block rounded-lg bg-surface-raised px-4 py-3">
              <span className="block text-[15px] font-medium text-text-primary">{featured.navLabel}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-text-secondary">{menuLines[featured.slug]}</span>
            </Link>
            {groups.map((g) => (
              <div key={g.title} className="mt-4">
                <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{g.title}</p>
                <ul className="mt-1 grid grid-cols-2 gap-x-4">
                  {g.pages.map((p) => (
                    <li key={p.slug}>
                      <Link href={p.path} className="block border-b border-line py-2.5 text-[15px] text-text-secondary hover:text-text-primary">
                        {p.navLabel}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <ul className="mt-5 flex flex-col">
              {links.map((p) => (
                <li key={p.slug}>
                  <Link href={p.path} className="block border-b border-line py-3 text-[15px] font-medium text-text-primary">
                    {p.navLabel}
                  </Link>
                </li>
              ))}
              <li>
                <a href={SITE.docsUrl} className="block border-b border-line py-3 text-[15px] font-medium text-text-primary">
                  Docs
                </a>
              </li>
            </ul>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <a href={SITE.appUrl} className="rounded-md border border-line px-4 py-2.5 text-center text-sm text-text-primary">
                Sign in
              </a>
              <a href={SITE.appUrl} className="rounded-md bg-text-primary px-4 py-2.5 text-center text-sm font-medium text-surface">
                Get started
              </a>
            </div>
          </div>
        </details>
      </nav>
      <MenuCloser />
    </header>
  );
}
