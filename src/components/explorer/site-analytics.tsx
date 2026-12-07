"use client";

import Script from "next/script";
import { ANALYTICS_HOST } from "@/lib/security-headers";
import { BrowserVitals } from "./browser-vitals";

/** Page counts on the production origin: one cookieless script, and the policy in security-headers.ts admits no other. */
export function SiteAnalytics({ active }: { active: boolean }) {
  return (
    <>
      <BrowserVitals />
      {active && (
        <Script id="ZwSg9rf6GA" data-host={ANALYTICS_HOST} src={`${ANALYTICS_HOST}/js/script.js`} strategy="afterInteractive" async defer />
      )}
    </>
  );
}
