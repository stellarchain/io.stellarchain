import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Suspense } from "react";
import { ApplicationShell32 } from "@/components/application-shell32";
import { StellarProvider } from "@/components/explorer/stellar-provider";
import { ExplorerSearchDialog } from "@/components/explorer/global-search";
import { Spinner } from "@/components/ui/spinner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ANTUIKIT_CSS_VAR_KEY } from "@/registry/antuikit/lib/explorer-theme";
import { THEME_COLOR } from "@/lib/ui-classes";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Display accent only: one italic word inside a hero title.
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "StellarChain — Stellar Explorer",
  description:
    "Explore Stellar in real time. Live ledgers, transactions, accounts, issued assets, and Soroban smart contracts powered by Orion.",
  openGraph: {
    title: "StellarChain — The network, now",
    description:
      "An open view of Stellar. Every ledger, every transaction, as it happens.",
    type: "website",
  },
};

// Phone browser bars match the theme; the shell re-syncs it when a theme is chosen manually.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      suppressHydrationWarning
      lang="en"
      className={`${sans.variable} ${serif.variable} ${mono.variable} ${ANTUIKIT_CSS_VAR_KEY} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('stellarchain-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches),r=document.documentElement;r.classList.toggle('dark',d);r.classList.toggle('light',!d);r.style.colorScheme=d?'dark':'light';}catch(e){}",
          }}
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
                <ApplicationShell32>{children}</ApplicationShell32>
                <ExplorerSearchDialog />
              </StellarProvider>
            </div>
          </Suspense>
        </TooltipProvider>
      </body>
    </html>
  );
}
