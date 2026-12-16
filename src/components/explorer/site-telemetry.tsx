"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MONITORING_ORIGIN } from "@/lib/browser-monitoring-location";
import { useAnalyticsConsent } from "@/lib/analytics-consent";
import { googleFrameOrigin, subscribeMeasurements } from "@/lib/google-events";
import { browserPagePath } from "@/lib/browser-page-path";
import { pageLabel } from "@/lib/page-counts";

const BrowserVitals = dynamic(() => import("./browser-vitals").then(module => module.BrowserVitals));

function GoogleAnalytics({ pathname }: { pathname: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    const send = (event: object) => frame.current?.contentWindow?.postMessage(event, googleFrameOrigin);
    let unsubscribe: (() => void) | undefined;
    const view = () => {
      if (document.visibilityState !== "visible" || window.location.pathname !== pathname) return;
      document.removeEventListener("visibilitychange", view);
      const label = browserPagePath(pathname, window.location.search);
      if (!label) return;
      send({ name: "page_view", label });
      unsubscribe = subscribeMeasurements(event => {
        // Actions belong to the current view. Web Vitals carry their original navigation URL.
        if (event.value !== undefined) return send(event);
        const current = browserPagePath(event.label, window.location.search);
        if (current) send({ ...event, label: current });
      });
    };
    document.addEventListener("visibilitychange", view);
    view();
    return () => {
      document.removeEventListener("visibilitychange", view);
      unsubscribe?.();
    };
  }, [loaded, pathname]);

  return (
    <iframe
      ref={frame}
      hidden
      title="Google Analytics"
      sandbox="allow-scripts allow-same-origin"
      referrerPolicy="no-referrer"
      src={googleFrameOrigin + "/"}
      onLoad={() => setLoaded(true)}
    />
  );
}

export function SiteTelemetry() {
  const allowed = useAnalyticsConsent();
  const pathname = usePathname();
  // A filter edit can update the query on every keystroke. Count once per pathname.
  const page = pageLabel(pathname);
  const mainnet = typeof window !== "undefined" && window.location.origin === MONITORING_ORIGIN;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!mainnet) return;
    let timer: number | undefined;
    // Leave initial page resources ahead of the performance observer.
    const load = () => { timer = window.setTimeout(() => setReady(true), 1_500); };
    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true });
    return () => {
      window.removeEventListener("load", load);
      window.clearTimeout(timer);
    };
  }, [mainnet]);
  useEffect(() => {
    if (!ready || !mainnet || !page || navigator.doNotTrack === "1" ||
        ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true)) return;
    const count = () => {
      if (document.visibilityState !== "visible" || window.location.pathname !== pathname) return;
      document.removeEventListener("visibilitychange", count);
      const label = browserPagePath(page, window.location.search);
      if (!label) return;
      void fetch("/api/telemetry/page", {
        method: "POST", headers: { "x-public-page": label },
        credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", keepalive: true,
      }).catch(() => { /* Page counts are best effort. */ });
    };
    document.addEventListener("visibilitychange", count);
    count();
    return () => document.removeEventListener("visibilitychange", count);
  }, [mainnet, page, pathname, ready]);
  return (
    <>
      {/* Next registers observers without a teardown. Keep one set per document.
          Each destination enforces its own page policy in the report callback. */}
      {ready && <BrowserVitals />}
      {allowed && mainnet && page && <GoogleAnalytics pathname={page} />}
    </>
  );
}
