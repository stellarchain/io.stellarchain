"use client";

import { useReportWebVitals } from "next/web-vitals";
import { recordBrowserSignal } from "@/lib/browser-monitoring";
import { browserPagePath } from "@/lib/browser-page-path";
import { trackVital } from "@/lib/google-events";
import { mainnetUrl, monitoringPage } from "@/lib/browser-monitoring-location";
import { poorWebVital } from "@/lib/browser-monitoring-policy";

const report: Parameters<typeof useReportWebVitals>[0] = ({ name, value, navigationURL, navigationType }) => {
  const hardNavigation = performance.getEntriesByType("navigation")[0]?.name;
  const measuredUrl = navigationURL ?? (navigationType === "soft-navigation" ? undefined : hardNavigation);
  const location = measuredUrl && mainnetUrl(measuredUrl);
  if (!location) return;
  const path = browserPagePath(location.pathname, location.search);
  if (path) trackVital(name, value, path);
  const vital = poorWebVital(name, value);
  if (!vital) return;
  const page = monitoringPage(location.href);
  if (page) recordBrowserSignal({ name: "poor_web_vital", ...vital }, page);
};

export function BrowserVitals() {
  useReportWebVitals(report);
  return null;
}
