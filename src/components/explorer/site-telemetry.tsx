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
  const canCount = allowed && (ready || pathname !== "/" + section);
  useEffect(() => {
    if (!canCount || navigator.doNotTrack === "1" ||
        ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true)) return;
    const path = "/" + section;
    const landing = pathname === path;

    // A renderer can open thousands of individual records. Count a record only
    // after real input. No details about that input leave this function.
    const controller = new AbortController();
    const count = (event?: Event) => {
      if (event?.isTrusted === false || document.visibilityState !== "visible" || location.pathname !== pathname) return;
      controller.abort();
      void fetch("/api/telemetry/page", {
        method: "POST", headers: { "x-page-section": path },
        credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", keepalive: true,
      }).catch(() => { /* Page counts are best effort. */ });
    };
    const options = { passive: true, signal: controller.signal };
    if (landing) {
      document.addEventListener("visibilitychange", count, options);
      count();
    } else {
      for (const type of ["pointerdown", "keydown", "wheel"]) window.addEventListener(type, count, options);
    }
    return () => controller.abort();
  }, [canCount, pathname, section]);
  return ready ? <BrowserVitals /> : null;
}
