import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Suspense } from "react";
import { ApplicationShell32 } from "@/components/application-shell32";
import { ExplorerHistoryGate, StellarProvider } from "@/components/explorer/stellar-provider";
import { ExplorerSearchDialog } from "@/components/explorer/global-search";
import { SiteTelemetry } from "@/components/explorer/site-telemetry";
import { Spinner } from "@/components/ui/spinner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ANTUIKIT_CSS_VAR_KEY } from "@/registry/antuikit/lib/explorer-theme";
import { THEME_COLOR } from "@/lib/ui-classes";
import { themeBootstrap } from "@/lib/document-theme";
import { startupBrowserMonitoringScript } from "@/lib/startup-browser-monitoring";
import { startupChunkRetryScript } from "@/lib/startup-chunk-retry";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { SANDBOX_ROBOTS, SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";
import { ANALYTICS_ORIGIN } from "@/lib/site-analytics-policy";
import "./globals.css";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Display accent only: one italic word inside a hero title.
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  robots: IS_MAINNET ? { "max-image-preview": "large" } : SANDBOX_ROBOTS,
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
};

// Phone browser bars match the theme; the shell re-syncs it when a theme is chosen manually.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const mainnetTelemetry = IS_MAINNET && SITE_URL === ANALYTICS_ORIGIN && process.env.NODE_ENV === "production";
  return (
    <html
      suppressHydrationWarning
      lang="en"
      className={`${sans.variable} ${serif.variable} ${mono.variable} ${ANTUIKIT_CSS_VAR_KEY} h-full antialiased max-lg:scroll-pb-(--explorer-mobile-tab-bar-inset)`}
    >
      <head>
        {mainnetTelemetry && <script dangerouslySetInnerHTML={{ __html: startupBrowserMonitoringScript }} />}
        <script dangerouslySetInnerHTML={{ __html: startupChunkRetryScript }} />
        <script
          dangerouslySetInnerHTML={{ __html: themeBootstrap(THEME_COLOR) }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <TooltipProvider>
          <Suspense fallback={<div className="flex min-h-48 items-center justify-center"><Spinner aria-label="Loading explorer" /></div>}>
            {/* The kit's text styles for everything inside. Its tokens come from the
                static variables on <html>; antd itself is not mounted (see
                docs/DESIGN-SYSTEM.md, "No antd runtime"). */}
            <div className="explorer-app">
              <StellarProvider>
                <ApplicationShell32><ExplorerHistoryGate allowToolsPage>{children}</ExplorerHistoryGate></ApplicationShell32>
                <ExplorerHistoryGate showStatus={false}><ExplorerSearchDialog /></ExplorerHistoryGate>
              </StellarProvider>
            </div>
          </Suspense>
        </TooltipProvider>
        {mainnetTelemetry && (
          <Suspense fallback={null}>
            <SiteTelemetry cloudflareToken={process.env.NEXT_PUBLIC_CLOUDFLARE_WEB_ANALYTICS_TOKEN?.trim()} />
          </Suspense>
        )}
      </body>
    </html>
  );
}
