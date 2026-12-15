"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MONITORING_ORIGIN, monitoringSection } from "@/lib/browser-monitoring-location";

const BrowserVitals = dynamic(() => import("./browser-vitals").then(module => module.BrowserVitals));

export function SiteTelemetry() {
  const pathname = usePathname();
  const section = monitoringSection(pathname);
  const allowed = typeof window !== "undefined" && window.location.origin === MONITORING_ORIGIN && section !== null;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!allowed) return;
    let timer: number | undefined;
    // Leave initial page resources ahead of the performance observer.
    const load = () => { timer = window.setTimeout(() => setReady(true), 1_500); };
    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true });
    return () => {
      window.removeEventListener("load", load);
      window.clearTimeout(timer);
    };
  }, [allowed]);
  useEffect(() => {
    if (!ready || !allowed || pathname !== "/" + section || navigator.doNotTrack === "1" ||
        ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true)) return;
    const count = () => {
      if (document.visibilityState !== "visible" || window.location.pathname !== pathname) return;
      document.removeEventListener("visibilitychange", count);
      void fetch("/api/telemetry/page", {
        method: "POST", headers: { "x-public-page": "/" + section },
        credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", keepalive: true,
      }).catch(() => { /* Page counts are best effort. */ });
    };
    document.addEventListener("visibilitychange", count);
    count();
    return () => document.removeEventListener("visibilitychange", count);
  }, [allowed, pathname, ready, section]);
  return ready ? <BrowserVitals /> : null;
}
