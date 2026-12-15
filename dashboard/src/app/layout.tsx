import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ClientShell } from "@/components/client-shell";
import { RouteHead } from "@/components/route-head";
import { THEME_COLOR } from "@/lib/link-preview";
import { GoogleAnalytics } from "@/components/google-analytics";
import { ErrorReporting } from "@/components/error-reporting";
import { BOOT_RECOVERY_SCRIPT, BOOT_STYLE } from "@/lib/boot-recovery";

export const metadata: Metadata = {
  // No title or description here: the shell names each tab after its page
  // (client-shell.tsx), and RouteHead writes each page's description and link
  // preview from lib/routes.ts.
  applicationName: "CoderHelm",
  // An app a phone can add to its Home Screen: on an iPhone, notifications
  // from CoderHelm need it (iOS 16.4 and later).
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CoderHelm", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: THEME_COLOR,
  colorScheme: "dark",
  // Draw under the notch and the home indicator; the shell pads itself by
  // env(safe-area-inset-*) (top bar, bottom bar, Menu sheet, dialogs).
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        {/* Inline on purpose: these must work when /_next files fail to load. */}
        <style dangerouslySetInnerHTML={{ __html: BOOT_STYLE }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_RECOVERY_SCRIPT }} />
        {/* Where the API is, set per deployment (lib/runtime-config.ts). Loaded
            before the app so every call can read it. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/runtime-config.js" />
      </head>
      <body className="bg-canvas text-fg min-h-screen antialiased">
        <RouteHead />
        <GoogleAnalytics />
        <ErrorReporting />
        <ClientShell>{children}</ClientShell>
      </body>
    </html>
  );
}
