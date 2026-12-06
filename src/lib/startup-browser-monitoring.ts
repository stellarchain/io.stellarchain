import { ANALYTICS_ORIGIN } from "./site-analytics-policy";
import { monitoredSections } from "./browser-monitoring-location";

declare global {
  interface Window {
    __stellarConnectBrowserMonitor?: (report: (event: Event) => void) => void;
  }
}

// This runs before the application bundles. Keep the buffer bounded and drain
// it into the same reporter that handles failures after hydration.
function captureStartupErrors(origin: string, sections: readonly string[]) {
  if (location.origin !== origin) return;
  const pending: Event[] = [];
  const startingPath = location.pathname;
  let report: ((event: Event) => void) | undefined;
  const listeners = {
    capture(event: Event) {
      try {
        const section = location.pathname.split("/", 2)[1];
        if (section && !sections.includes(section)) return;
        if (!(event instanceof ErrorEvent || event.type === "unhandledrejection" ||
          event.target instanceof HTMLScriptElement || event.target instanceof HTMLLinkElement)) return;
        if (report) report(event);
        else if (pending.length < 8) pending.push(event);
      } catch { /* Browser diagnostics must be isolated from application errors. */ }
    },
  };
  window.addEventListener("error", listeners.capture, true);
  window.addEventListener("unhandledrejection", listeners.capture);
  window.__stellarConnectBrowserMonitor = receive => {
    delete window.__stellarConnectBrowserMonitor;
    report = receive;
    if (location.pathname === startingPath) pending.forEach(listeners.capture);
    pending.length = 0;
  };
}

export const startupBrowserMonitoringScript =
  `(${captureStartupErrors.toString()})(${JSON.stringify(ANALYTICS_ORIGIN)},${JSON.stringify(monitoredSections)})`;
