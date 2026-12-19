import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { Logo } from '@/components/logo';
import { SITE, gitConfig } from './shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: <Logo />,
      url: '/',
    },
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
    // The same plain links as coderhelm.com's header: Product, Docs (here),
    // Pricing, then Sign in. The changelog is in the docs sidebar.
    links: [
      { text: 'Product', url: SITE.homeUrl, external: true },
      { text: 'Pricing', url: `${SITE.homeUrl}/pricing/`, external: true },
      { text: 'Sign in', url: SITE.appUrl, external: true },
    ],
  };
}
