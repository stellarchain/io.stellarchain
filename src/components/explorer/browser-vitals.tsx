"use client";

import { useReportWebVitals } from "next/web-vitals";
import { recordBrowserSignal } from "@/lib/browser-monitoring";
import { browserPagePath } from "@/lib/browser-page-path";
import { trackVital } from "@/lib/google-events";
import { mainnetUrl, monitoringPage } from "@/lib/browser-monitoring-location";
import { webVitalSignal } from "@/lib/browser-monitoring-policy";

let sampleDocument: boolean | undefined;

function sampleKey(metricId: string) {
  if (navigator.doNotTrack === "1" ||
      ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true)) return;
  sampleDocument ??= Math.random() < 0.05;
  if (sampleDocument) return metricId;
}

const report: Parameters<typeof useReportWebVitals>[0] = ({ id, name, value, navigationURL, navigationType }) => {
  const hardNavigation = performance.getEntriesByType("navigation")[0]?.name;
  const measuredUrl = navigationURL ?? (navigationType === "soft-navigation" ? undefined : hardNavigation);
  const location = measuredUrl && mainnetUrl(measuredUrl);
  if (!location) return;
  const path = browserPagePath(location.pathname, location.search);
  if (path) trackVital(name, value, path);
  const page = monitoringPage(location.href);
  if (!page) return;
  const nav = name === "LCP" && navigationType !== "soft-navigation"
    ? performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined
    : undefined;
  const ttfbMs = nav && Number.isFinite(nav.responseStart) && nav.responseStart >= 0 ? nav.responseStart : undefined;
  const signal = webVitalSignal(name, value, sampleKey(id), ttfbMs);
  if (signal) recordBrowserSignal(signal, page);
};

export function BrowserVitals() {
  useReportWebVitals(report);
  return null;
}
