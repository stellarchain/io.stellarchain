"use client";

import Script from "next/script";
import { GOOGLE_TAG_ID, googleTagBootstrap } from "@/lib/site-analytics";
import { BrowserVitals } from "./browser-vitals";

export function SiteAnalytics({ active, cloudflareToken }: { active: boolean; cloudflareToken?: string }) {
  return (
    <>
      <BrowserVitals />
      {active && (
        <>
          <Script id="ZwSg9rf6GA" data-host="https://stats.co" src="https://stats.co/js/script.js" strategy="afterInteractive" async defer />
          <Script id="google-tag-bootstrap" strategy="afterInteractive">{googleTagBootstrap}</Script>
          <Script src={`https://www.googletagmanager.com/gtm.js?id=${GOOGLE_TAG_ID}`} strategy="afterInteractive" async />
          {cloudflareToken && (
            <Script
              src="https://static.cloudflareinsights.com/beacon.min.js"
              data-cf-beacon={JSON.stringify({ token: cloudflareToken })}
              strategy="afterInteractive"
              type="module"
              crossOrigin="anonymous"
            />
          )}
        </>
      )}
    </>
  );
}
