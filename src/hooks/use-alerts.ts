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
  type AlertRule,
  type CreateAlertRuleInput,
  type UpdateAlertRuleInput,
} from "@/lib/alerts-client";
import { createAlertsStore, type AlertsState } from "@/lib/alerts-store";

// One store for every alerts widget on the page. Its refresh order and failure
// handling live in `alerts-store`, where they are tested without a browser.
const store = createAlertsStore({
  status: fetchAlertsStatus,
  rules: fetchAlertRules,
  deliveries: () => fetchAlertDeliveries(25),
});

export const refreshAlertsStore = (force = false) => store.refresh(force);

export function useAlerts() {
  const [snapshot, setSnapshot] = useState<AlertsState>(store.getState);

  useEffect(() => {
    const sync = () => setSnapshot(store.getState());
    // The first widget to subscribe starts the read; this one then takes whatever is held.
    const unsubscribe = store.subscribe(sync);
    sync();
    return unsubscribe;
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
    store.setEvaluation(outcome);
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
