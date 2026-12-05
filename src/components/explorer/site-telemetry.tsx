"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { afterInitialLoad, browserMonitoringEnabled, startBrowserMonitoring } from "@/lib/browser-monitoring";
import { analyticsAllowed } from "@/lib/site-analytics";

const SiteAnalytics = dynamic(() => import("./site-analytics").then(module => module.SiteAnalytics));
const subscribeToOrigin = () => () => {};
const browserOrigin = () => window.location.origin;
const serverOrigin = () => "";

export function SiteTelemetry({ cloudflareToken }: { cloudflareToken?: string }) {
  const origin = useSyncExternalStore(subscribeToOrigin, browserOrigin, serverOrigin);
  const allowed = analyticsAllowed(origin, usePathname());
  const [ready, setReady] = useState(!browserMonitoringEnabled);
  useEffect(() => {
    if (!allowed || !browserMonitoringEnabled) return;
    startBrowserMonitoring(async url => (await import("@/lib/faro-browser")).startFaro(url));
    return afterInitialLoad(() => setReady(true));
  }, [allowed]);
  return allowed && ready ? <SiteAnalytics cloudflareToken={cloudflareToken} /> : null;
}
