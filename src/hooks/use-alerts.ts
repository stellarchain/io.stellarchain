"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createAlertRule,
  deleteAlertRule,
  evaluateAlertRule,
  fetchAlertDeliveries,
  fetchAlertRules,
  fetchAlertsStatus,
  updateAlertRule,
  type AlertDelivery,
  type AlertEvaluationOutcome,
  type AlertRule,
  type AlertsStatus,
  type CreateAlertRuleInput,
  type UpdateAlertRuleInput,
} from "@/lib/alerts-client";

interface AlertsStoreState {
  loading: boolean;
  status: AlertsStatus | null;
  rules: AlertRule[];
  deliveries: AlertDelivery[];
  error: string | null;
  lastEvaluation: AlertEvaluationOutcome | null;
}

let state: AlertsStoreState = {
  loading: true,
  status: null,
  rules: [],
  deliveries: [],
  error: null,
  lastEvaluation: null,
};

let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function setState(patch: Partial<AlertsStoreState>) {
  state = { ...state, ...patch };
  notify();
}

export async function refreshAlertsStore(force = false): Promise<void> {
  if (inflight && !force) return inflight;
  const run = (async () => {
    setState({ error: null });
    try {
      const status = await fetchAlertsStatus();
      if (!status.configured || !status.reachable) {
        setState({ loading: false, status, rules: [], deliveries: [] });
        return;
      }
      const [rulesRes, deliveriesRes] = await Promise.all([
        fetchAlertRules(),
        fetchAlertDeliveries(25),
      ]);
      setState({
        loading: false,
        status,
        rules: rulesRes.rules,
        deliveries: deliveriesRes.deliveries,
        error: null,
      });
    } catch (err) {
      setState({
        loading: false,
        error: err instanceof Error ? err.message : "Could not load alerts state.",
      });
    }
  })().finally(() => {
    if (inflight === run) inflight = null;
  });
  inflight = run;
  return run;
}

export function useAlerts() {
  const [snapshot, setSnapshot] = useState<AlertsStoreState>(state);

  useEffect(() => {
    const sync = () => setSnapshot(state);
    listeners.add(sync);
    if (listeners.size === 1 && (state.loading || !state.status)) {
      void refreshAlertsStore();
    } else {
      sync();
    }
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const refresh = useCallback(() => refreshAlertsStore(true), []);

  const createRule = useCallback(async (input: CreateAlertRuleInput) => {
    const created = await createAlertRule(input);
    await refreshAlertsStore(true);
    return created.rule;
  }, []);

  const toggleRule = useCallback(async (rule: AlertRule, enabled: boolean) => {
    await updateAlertRule(rule.id, { enabled });
    await refreshAlertsStore(true);
  }, []);

  const patchRule = useCallback(async (id: string, input: UpdateAlertRuleInput) => {
    await updateAlertRule(id, input);
    await refreshAlertsStore(true);
  }, []);

  const removeRule = useCallback(async (id: string) => {
    await deleteAlertRule(id);
    await refreshAlertsStore(true);
  }, []);

  const evaluateRule = useCallback(async (id: string) => {
    const outcome = await evaluateAlertRule(id);
    setState({ lastEvaluation: outcome });
    await refreshAlertsStore(true);
    return outcome;
  }, []);

  return {
    ...snapshot,
    refresh,
    createRule,
    toggleRule,
    patchRule,
    removeRule,
    evaluateRule,
  };
}
