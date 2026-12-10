"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MONITORING_ORIGIN, monitoringSection } from "@/lib/browser-monitoring-location";

const BrowserVitals = dynamic(() => import("./browser-vitals").then(module => module.BrowserVitals));

export function SiteTelemetry() {
  const pathname = usePathname();
  const allowed = typeof window !== "undefined" && window.location.origin === MONITORING_ORIGIN && monitoringSection(pathname) !== null;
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
  return ready ? <BrowserVitals /> : null;
}
