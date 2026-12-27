import Link from "next/link";
import { SITE, featureMenu, pages } from "@/content/site";
import { PRICING_LIVE } from "@/content/flags";
import { Logo } from "./Logo";
import { CookieSettingsLink } from "./Consent";

export default function Footer() {
  // Security is about the company, not a feature, so it sits under Company.
  // The Markdown copies and llms.txt stay published for tools that read them,
  // linked from each page's head, not from the footer.
  // The product pages in the Product menu's order and with its labels.
  const product = featureMenu()
    .flatMap((g) => g.pages)
    .filter((p) => p.slug !== "security")
    .concat(pages.filter((p) => PRICING_LIVE && p.slug === "pricing"));
  const trust = pages.find((p) => p.slug === "security")!;
  const legal = pages.filter((p) => p.kind === "legal" && p.slug !== "contact");
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <Logo />
            {SITE.name}
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-text-secondary">{SITE.tagline}</p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Product</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {product.map((p) => (
              <li key={p.slug}>
                <Link href={p.path} className="text-text-secondary hover:text-text-primary">
                  {p.navLabel}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Resources</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li><a href={SITE.docsUrl} className="text-text-secondary hover:text-text-primary">Docs</a></li>
            <li><a href={SITE.changelogUrl} className="text-text-secondary hover:text-text-primary">Changelog</a></li>
            <li><a href={SITE.installUrl} className="text-text-secondary hover:text-text-primary">Self-hosting guide</a></li>
            <li><a href={`${SITE.docsUrl}/api/`} className="text-text-secondary hover:text-text-primary">API</a></li>
            <li><a href="https://github.com/CoderHelm" className="text-text-secondary hover:text-text-primary">GitHub</a></li>
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Company</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link href={trust.path} className="text-text-secondary hover:text-text-primary">{trust.navLabel}</Link></li>
            <li><Link href="/contact/" className="text-text-secondary hover:text-text-primary">Contact</Link></li>
            {legal.map((p) => (
              <li key={p.slug}>
                <Link href={p.path} className="text-text-secondary hover:text-text-primary">
                  {p.navLabel}
                </Link>
              </li>
            ))}
            <li><CookieSettingsLink className="text-text-secondary hover:text-text-primary" /></li>
            <li><a href={`mailto:${SITE.email}`} className="text-text-secondary hover:text-text-primary">{SITE.email}</a></li>
          </ul>
        </div>
      </div>
      <div className="mx-auto max-w-6xl border-t border-line px-4 py-6 text-xs text-text-muted sm:px-6">
        © {SITE.year} {SITE.name}. Updated {SITE.updatedLabel}.
      </div>
    </footer>
  );
}
