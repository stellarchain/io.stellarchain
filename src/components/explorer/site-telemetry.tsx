"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { analyticsAllowed } from "@/lib/site-analytics-policy";

const SiteAnalytics = dynamic(() => import("./site-analytics").then(module => module.SiteAnalytics));

export function SiteTelemetry({ cloudflareToken }: { cloudflareToken?: string }) {
  const pathname = usePathname();
  const allowed = typeof window !== "undefined" && analyticsAllowed(window.location.origin, pathname);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!allowed) return;
    let timer: number | undefined;
    // Leave initial page resources ahead of optional telemetry code and beacons.
    const load = () => { timer = window.setTimeout(() => setReady(true), 1_500); };
    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true });
    return () => {
      window.removeEventListener("load", load);
      window.clearTimeout(timer);
    };
  }, [allowed]);
  return ready ? <SiteAnalytics active={allowed} cloudflareToken={cloudflareToken} /> : null;
}
