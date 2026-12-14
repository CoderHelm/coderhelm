import { source } from '@/lib/source';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { baseOptions } from '@/lib/layout.shared';
import { CookieSettingsLink } from '@/components/consent';

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <DocsLayout
      tree={source.getPageTree()}
      {...baseOptions()}
      sidebar={{ footer: <CookieSettingsLink className="px-2 text-start text-xs text-fd-muted-foreground hover:text-fd-foreground" /> }}
    >
      {children}
    </DocsLayout>
  );
}
