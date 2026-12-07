import type { AlertDelivery, AlertEvaluationOutcome, AlertRule, AlertsStatus } from "./alerts-client";

export interface AlertsState {
  loading: boolean;
  /** The latest status read. Null until one completes, and again after one fails. */
  status: AlertsStatus | null;
  /** True once a read has returned the rules and deliveries. Until then both lists are unknown, not empty. */
  listsRead: boolean;
  rules: AlertRule[];
  deliveries: AlertDelivery[];
  /** Why the latest read failed. Lists from an earlier read stay, and are no longer current. */
  error: string | null;
  lastEvaluation: AlertEvaluationOutcome | null;
}

export interface AlertsReads {
  status(): Promise<AlertsStatus>;
  rules(): Promise<{ rules: AlertRule[] }>;
  deliveries(): Promise<{ deliveries: AlertDelivery[] }>;
}

const failure = (error: unknown) => (error instanceof Error ? error.message : "Could not load alerts state.");

/** The alerts state shared by every widget on the page, read through `reads`. */
export function createAlertsStore(reads: AlertsReads) {
  let state: AlertsState = { loading: true, status: null, listsRead: false, rules: [], deliveries: [], error: null, lastEvaluation: null };
  let started = 0;
  let inflight: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<AlertsState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  async function read(apply: (patch: Partial<AlertsState>) => void) {
    let status: AlertsStatus;
    try {
      status = await reads.status();
    } catch (error) {
      return apply({ loading: false, status: null, error: failure(error) });
    }
    if (!status.configured || !status.reachable) return apply({ loading: false, status, listsRead: false, rules: [], deliveries: [], error: null });
    try {
      const [rules, deliveries] = await Promise.all([reads.rules(), reads.deliveries()]);
      apply({ loading: false, status, listsRead: true, rules: rules.rules, deliveries: deliveries.deliveries, error: null });
    } catch (error) {
      // The status was read: a list that fails is not an engine that is down.
      apply({ loading: false, status, error: failure(error) });
    }
  }

  function refresh(force = false): Promise<void> {
    if (inflight && !force) return inflight;
    const sequence = ++started;
    // Forced refreshes overlap. Only the latest one started may write, so an
    // older read that resolves late cannot put superseded lists back.
    const run = read(patch => {
      if (sequence === started) set(patch);
    }).finally(() => {
      if (inflight === run) inflight = null;
    });
    inflight = run;
    return run;
  }

  return {
    getState: () => state,
    refresh,
    setEvaluation: (lastEvaluation: AlertEvaluationOutcome) => set({ lastEvaluation }),
    /** The first subscriber reads when nothing current is held (never read, or the latest read failed); later ones share it. */
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1 && (state.loading || !state.status || state.error !== null)) void refresh();
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

type Lists = Pick<AlertsState, "status" | "listsRead" | "error">;

/** Where the rules and deliveries stand. Only `read` lets an empty list mean there is nothing. */
export function alertsLists({ status, listsRead }: Lists): "read" | "failed" | "offline" | "unknown" {
  if (listsRead) return "read";
  if (!status) return "unknown";
  return status.configured && status.reachable ? "failed" : "offline";
}

/** A channel as the latest status read gave it. No status read means unknown, not offline. */
export function alertChannel(status: AlertsStatus | null, channel: "webhook" | "email"): { label: string; live: boolean } {
  if (!status) return { label: "Unknown", live: false };
  if (!status.reachable) return { label: "Offline", live: false };
  if (!status.configured) return { label: "Unavailable", live: false };
  if (status.channels[channel]) return { label: "Live", live: true };
  return { label: channel === "email" ? "SMTP not configured" : "Unavailable", live: false };
}

/** What stands in for the delivery list, or null when there are deliveries to list. */
export function deliveriesNote(state: Lists & { deliveries: number }): string | null {
  if (state.deliveries > 0) return null;
  switch (alertsLists(state)) {
    case "read":
      return state.error ? "No deliveries at the last successful read." : "No deliveries recorded yet — create and evaluate a webhook rule.";
    case "offline":
      return state.status?.reachable ? "Alerts not configured · deliveries were not read" : "Engine offline · deliveries were not read";
    default:
      return "Deliveries could not be read.";
  }
}

/** The rule count. The figure is null until a read has returned the rules: an unread list is not zero rules. */
export function rulesCount({ listsRead, rules }: Pick<AlertsState, "listsRead" | "rules">): { figure: number | null; note: string } {
  if (!listsRead) return { figure: null, note: "rules not read" };
  return { figure: rules.length, note: `${rules.length === 1 ? "rule" : "rules"} · ${rules.filter(rule => rule.enabled).length} active` };
}

const ENGINE_UNAVAILABLE = { title: "Alerts engine is unavailable for rule creation.", hint: "Check /api/alerts/status configuration." };

/** What the rules widget says when it lists no rule. "No rules saved" needs a completed read. */
export function rulesEmptyNote(state: Lists): { title: string; hint: string } {
  switch (alertsLists(state)) {
    case "read":
      if (state.error) return { title: "No rules at the last successful read.", hint: "The latest alerts read failed." };
      return state.status?.channels.webhook
        ? { title: "No webhook rules saved in this browser yet.", hint: "Click + New rule to monitor a watched account or contract." }
        : ENGINE_UNAVAILABLE;
    case "offline":
      return ENGINE_UNAVAILABLE;
    case "failed":
      return { title: "Saved rules could not be read.", hint: "They are not shown until a read succeeds." };
    default:
      return { title: "Alerts status could not be read.", hint: "Saved rules are not shown until a read succeeds." };
  }
}
