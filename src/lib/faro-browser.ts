import {
  EVENT_SESSION_EXTEND, EVENT_SESSION_RESUME, EVENT_SESSION_START, initializeFaro,
  SessionInstrumentation, TransportItemType, WebVitalsInstrumentation,
  type BeforeSendHook, type EventEvent, type ExceptionEvent, type MeasurementEvent,
} from "@grafana/faro-web-sdk";
import { monitoringPage, monitoringScript, readFailureAttributes } from "./browser-monitoring-policy";
import type { RecordedSignal } from "./browser-monitoring";

const sessionEvents = new Set([EVENT_SESSION_START, EVENT_SESSION_EXTEND, EVENT_SESSION_RESUME]);
const beforeSend: BeforeSendHook = (item) => {
  const page = monitoringPage(item.meta.page?.url ?? window.location.href);
  if (!page || !monitoringPage(window.location.href)) return null;
  const { app, browser, sdk, session } = item.meta;
  // Faro's following sampling hook reads and removes isSampled before transport.
  const meta = { app, browser, sdk, session: {
    id: session?.id, attributes: { isSampled: session?.attributes?.isSampled ?? "false" },
    overrides: { geoLocationTrackingEnabled: false },
  }, page: { url: page } };
  if (item.type === TransportItemType.MEASUREMENT) {
    const { type, values, timestamp } = item.payload as MeasurementEvent;
    return { ...item, meta, payload: { type, values, timestamp } };
  }
  if (item.type === TransportItemType.EXCEPTION) {
    const { type, value, timestamp, stacktrace } = item.payload as ExceptionEvent;
    return { ...item, meta, payload: { type, value, timestamp, stacktrace } };
  }
  if (item.type === TransportItemType.EVENT) {
    const { name, timestamp, domain, attributes } = item.payload as EventEvent;
    if (name === "orion_read_failed" || name === "live_feed" || name === "script_load_attempt_failed") {
      return { ...item, meta, payload: { name, timestamp, domain, attributes } };
    }
    if (sessionEvents.has(name)) return { ...item, meta, payload: { name, timestamp, domain } };
  }
  return null;
};

export function startFaro(url: string): (signal: RecordedSignal) => void {
  const rate = Number(process.env.NEXT_PUBLIC_FARO_SAMPLE_RATE ?? "0.1");
  const faro = initializeFaro({
    url,
    app: {
      name: "StellarChain Mainnet", environment: "production", version: process.env.NEXT_PUBLIC_FARO_RELEASE,
    },
    instrumentations: [new SessionInstrumentation(), new WebVitalsInstrumentation()],
    sessionTracking: { persistent: false, samplingRate: rate >= 0 && rate <= 1 ? rate : 0.1 },
    trackGeolocation: false,
    preventGlobalExposure: true,
    beforeSend,
  });
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (navigation) faro.api.pushMeasurement({ type: "page_navigation", values: {
    response_start_ms: navigation.responseStart, dom_content_loaded_ms: navigation.domContentLoadedEventEnd,
  } });

  return (signal) => {
    const page = monitoringPage(signal.page);
    if (!page) return;
    if (signal.name === "browser_error") {
      const script = signal.script ? monitoringScript(signal.script) : undefined;
      faro.api.pushError(new Error(signal.kind), { type: signal.kind, stackFrames: script ? [{
        filename: script, function: "", lineno: signal.line, colno: signal.column,
      }] : [] });
    } else if (signal.name === "script_load_attempt_failed") {
      const script = monitoringScript(signal.script);
      if (script) faro.api.pushEvent(signal.name, { page, script });
    } else if (signal.name === "orion_read_failed") {
      const attributes = readFailureAttributes(signal.path, signal.outcome, signal.context);
      if (attributes) faro.api.pushEvent(signal.name, { ...attributes, page });
    } else {
      const { state, duration } = signal;
      faro.api.pushEvent(signal.name, { state, page,
        ...(duration !== undefined && { duration_ms: String(Math.max(0, Math.round(duration))) }),
      });
    }
  };
}
