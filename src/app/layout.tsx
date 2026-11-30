import type { Metadata } from 'next';
import { Cairo, IBM_Plex_Mono, IBM_Plex_Sans_Arabic } from 'next/font/google';
import { ThemeProvider } from '@/components/ThemeProvider';
import { DensityProvider } from '@/hooks/useDensity';
import { AuthProvider } from '@/hooks/useAuth';
import { AdaptiveLanguageProvider } from '@/components/AdaptiveLanguageProvider';
import { CurrencyProvider } from '@/lib/useCurrency';
import { AppLayout } from '@/components/AppLayout';
import { DeferredGlobalUtilities } from '@/components/DeferredGlobalUtilities';
import { LocalizedSkipLink } from '@/components/LocalizedSkipLink';
import { WebVitalsReporter } from '@/components/observability/WebVitalsReporter';
import { PwaServiceWorkerRegistrar } from '@/components/PwaServiceWorkerRegistrar';
import { pageMetadata } from '@/lib/seo';
import { SIDEBAR_BOOTSTRAP } from '@/lib/navigation/sidebarPreference';
import './globals.css';
import '../styles/market-news-layout.css';
import './workspace-chrome-critical.css';
import './temporary-product-flags.css';

const ibmPlexSansArabic = IBM_Plex_Sans_Arabic({
  variable: '--font-body',
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

const cairo = Cairo({
  variable: '--font-heading',
  subsets: ['arabic', 'latin'],
  weight: ['600', '700'],
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
  weight: ['500', '600'],
  display: 'swap',
});

export function generateMetadata(): Metadata {
  return {
    ...pageMetadata({
    title: 'THE SFM — منصة مالية ذكية لإدارة أموالك ومشاريعك',
    path: '/',
    }),
    metadataBase: new URL('https://www.the-sfm.com'),
    icons: {
      icon: [
        { url: '/icons/favicon-16.png', sizes: '16x16', type: 'image/png' },
        { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
        { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      ],
      apple: '/icons/apple-touch-icon.png',
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      data-scroll-behavior="smooth"
      className={`${ibmPlexSansArabic.variable} ${cairo.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* A protected same-origin Preview manifest must send its existing browser cookie. */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body className="font-sans antialiased">
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOTSTRAP }} />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          storageKey="the-sfm-theme"
          enableSystem
          disableTransitionOnChange
        >
          <DensityProvider>
            <AuthProvider>
              <AdaptiveLanguageProvider>
                <WebVitalsReporter />
                <PwaServiceWorkerRegistrar />
                <LocalizedSkipLink />
                <CurrencyProvider>
                  <AppLayout>{children}</AppLayout>
                  <DeferredGlobalUtilities />
                </CurrencyProvider>
              </AdaptiveLanguageProvider>
            </AuthProvider>
          </DensityProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
