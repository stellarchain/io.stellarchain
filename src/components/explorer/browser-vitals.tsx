"use client";

import { useReportWebVitals } from "next/web-vitals";
import { recordBrowserSignal } from "@/lib/browser-monitoring";
import { monitoringPage } from "@/lib/browser-monitoring-location";
import { poorWebVital } from "@/lib/browser-monitoring-policy";

const report: Parameters<typeof useReportWebVitals>[0] = ({ name, value, navigationURL, navigationType }) => {
  const vital = poorWebVital(name, value);
  if (!vital) return;
  const hardNavigation = performance.getEntriesByType("navigation")[0]?.name;
  const measuredUrl = navigationURL ?? (navigationType === "soft-navigation" ? undefined : hardNavigation);
  const page = measuredUrl && monitoringPage(measuredUrl);
  if (page) recordBrowserSignal({ name: "poor_web_vital", ...vital }, page);
};

export function BrowserVitals() {
  useReportWebVitals(report);
  return null;
}
