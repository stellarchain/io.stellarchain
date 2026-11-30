"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { useSyncExternalStore } from "react";
import { analyticsAllowed, GOOGLE_TAG_ID, googleTagBootstrap } from "@/lib/site-analytics";

const subscribeToOrigin = () => () => {};
const browserOrigin = () => window.location.origin;
const serverOrigin = () => "";

export function SiteAnalytics({ cloudflareToken }: { cloudflareToken?: string }) {
  const origin = useSyncExternalStore(subscribeToOrigin, browserOrigin, serverOrigin);
  const pathname = usePathname();
  if (!analyticsAllowed(origin, pathname)) return null;

  return (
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
  );
}
