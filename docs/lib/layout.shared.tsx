import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { Logo } from '@/components/logo';
import { SITE, gitConfig } from './shared';

// Billing's go-live, the same switch as the site's src/content/flags.ts.
const PRICING_LIVE = ['1', 'true', 'on', 'yes'].includes((process.env.NEXT_PUBLIC_PRICING_LIVE ?? '').trim().toLowerCase());

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: <Logo />,
      url: '/',
    },
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
    // The same plain links as coderhelm.com's header: Product, Docs (here),
    // Pricing once paid plans start, then Sign in. The changelog is in the docs sidebar.
    links: [
      { text: 'Product', url: SITE.homeUrl, external: true },
      ...(PRICING_LIVE ? [{ text: 'Pricing', url: `${SITE.homeUrl}/pricing/`, external: true }] : []),
      { text: 'Sign in', url: SITE.appUrl, external: true },
    ],
  };
}
