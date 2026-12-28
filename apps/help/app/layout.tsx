import { ErrorTelemetryBoot } from '@/components/ErrorTelemetryBoot';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { BackToTop } from '@/components/BackToTop';
import { webSiteJsonLd } from '@/lib/structured-data';
import './globals.css';
import {
  APPEARANCE_BOOT_SCRIPT,
  DARK_READER_LOCK,
  JsonLd,
  PageViewBoot,
  ReflexBoot,
  PUBLIC_VIEWPORT,
  SITE_URL,
  WebVitalsBoot,
  trustedHtml,
  trustedTypesBootScript,
} from '@livedoc/ui';

// The LiveDoc help centre (docs/specs/018-help/help-app.md). Indexable static site served
// under /help by the router. No third-party scripts, it stays
// self-host-clean (docs/specs/002-project-scope/open-source-and-business-model.md).
// Trusted Types before anything else (docs/specs/016-platform/trusted-types.md): the default policy and the
// violation log, and this app's own scripts under its asset prefix: these pages load no third-party script.
const TRUSTED_TYPES_BOOT = trustedTypesBootScript('/help', []);

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // Consistent document titles across the help centre: every page reads
  // "<Page Title> | LiveDoc" (the template reaches every child segment;
  // the root index spells the suffix out itself). Link previews carry the
  // bare title, per the shared pageMetadata rule (docs/specs/018-help/help-app.md "SEO").
  title: {
    default: 'Help | LiveDoc',
    template: '%s | LiveDoc',
  },
  description:
    'Guides, tutorials, and answers for LiveDoc. Browse feature documentation, getting-started guides, and troubleshooting.',
  alternates: { canonical: '/help' },
  openGraph: {
    type: 'website',
    siteName: 'LiveDoc Help',
    locale: 'en_GB',
  },
  twitter: {
    card: 'summary_large_image',
  },
  robots: { index: true, follow: true },
  other: DARK_READER_LOCK,
  // Favicon is served BY this app: `app/icon.svg` with `app/icon.png` as its fallback (Next auto-injects both,
  // basePath-aware at /help/icon.svg) so the help centre owns its icon
  // instead of relying on the router forwarding a bare /icon.svg to another
  // worker (which 404s in standalone dev).
};

export const viewport: Viewport = PUBLIC_VIEWPORT;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the pre-paint script may add `dark` to <html>. The browser's chrome takes the page
    // ground, which the translucent site header shows (docs/specs/004-interface-design/appearance.md).
    <html lang="en-GB" data-chrome-surface="ground" suppressHydrationWarning>
      <head>
        {/* Trusted Types first (docs/specs/016-platform/trusted-types.md). */}
        <script dangerouslySetInnerHTML={{ __html: trustedHtml(TRUSTED_TYPES_BOOT) }} />
      </head>
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-800 antialiased dark:bg-slate-950 dark:text-slate-200">
        {/* Appearance before first paint (docs/specs/004-interface-design/appearance.md). */}
        <script dangerouslySetInnerHTML={{ __html: trustedHtml(APPEARANCE_BOOT_SCRIPT) }} />
        <JsonLd data={webSiteJsonLd()} />
        <ErrorTelemetryBoot />
        <PageViewBoot />
        <ReflexBoot />
        <WebVitalsBoot />
        <Header />
        <main className="flex-1 pb-16">{children}</main>
        <Footer />
        <BackToTop />
      </body>
    </html>
  );
}
