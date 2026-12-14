import Link from 'next/link';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { baseOptions } from '@/lib/layout.shared';
import { SITE } from '@/lib/shared';
import { LostCrew } from '@/components/lost-crew';
import { MissedPath, SearchButton } from '@/components/not-found-parts';

// The docs' page for any address they do not have. scripts/postbuild.mjs
// copies it to /errors/404.html, which CloudFront serves with a 404 status.
const POPULAR: { label: string; text: string; href: string }[] = [
  { label: 'Docs home', text: 'Every guide, from the first install on.', href: '/' },
  { label: 'Getting started', text: 'Connect GitHub and Jira and open your first pull request.', href: '/getting-started/' },
  { label: 'Self-hosting', text: 'Run CoderHelm in your own AWS account.', href: '/self-host/' },
  { label: 'Build a plugin', text: 'Add your own tools and pages.', href: '/plugins/' },
  { label: 'API', text: 'Every endpoint, with examples.', href: '/api/' },
  { label: 'coderhelm.com', text: 'The product, pricing and sign in.', href: SITE.homeUrl },
];

export default function NotFound() {
  return (
    <HomeLayout {...baseOptions()}>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-14 sm:px-6 sm:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
          <div>
            <p className="font-mono text-sm text-fd-muted-foreground">404 · Page not found</p>
            <h1 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">This page does not exist</h1>
            <p className="mt-4 max-w-md text-fd-muted-foreground">
              The link may be old, or the page may have moved. The crew is looking for it; meanwhile, search the docs or start from one of the pages below.
            </p>
            <div className="mt-6">
              <SearchButton />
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
        <h2 className="mt-16 text-lg font-semibold">Popular pages</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {POPULAR.map((p) => (
            <li key={p.label}>
              <Link href={p.href} className="block h-full rounded-xl border border-fd-border bg-fd-card p-4 transition-colors hover:bg-fd-accent">
                <span className="font-medium text-fd-foreground">{p.label}</span>
                <span className="mt-1 block text-sm text-fd-muted-foreground">{p.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </HomeLayout>
  );
}
