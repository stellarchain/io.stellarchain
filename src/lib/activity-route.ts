export const PAYMENT_KINDS = [
  ["all", "All payment records"],
  ["payment", "Direct payments"],
  ["path", "Path payments"],
  ["account", "Account funding and merges"],
  ["soroban", "Soroban records"],
] as const;

export const OPERATION_RECORD_FAMILIES = [
  { value: "all", label: "All operations" },
  { value: "payments", label: "Payments" },
  { value: "trading", label: "Trading" },
  { value: "contracts", label: "Soroban" },
  { value: "configuration", label: "Configuration" },
] as const;
export type OperationRecordFamily = (typeof OPERATION_RECORD_FAMILIES)[number]["value"];

export function operationRecordFamily(value: string | null): OperationRecordFamily | null {
  return OPERATION_RECORD_FAMILIES.find(family => family.value === value)?.value ?? null;
}

export type ActivityView = "records" | "overview";

/** Settings only the overview writes: its period and a picked hour. */
const OVERVIEW_SETTINGS = ["range", "weekday", "hour"] as const;
const hasOverviewSettings = (params: Pick<URLSearchParams, "has">) => OVERVIEW_SETTINGS.some(key => params.has(key));

/**
 * Transactions and Operations open on their records. A link names its view with `view`. One without
 * it that carries an overview setting was written while the overview was the default, so it still
 * opens the overview.
 */
export function activityView(params: Pick<URLSearchParams, "get" | "has">): ActivityView {
  const view = params.get("view");
  if (view === "overview" || view === "records") return view;
  return hasOverviewSettings(params) ? "overview" : "records";
}

/**
 * The query an activity page writes: `values` applied over the current one, a null removing its key.
 * The overview is always named. The records are named only while an overview setting stays in the
 * address, which would otherwise open the overview.
 */
export function activityQuery(params: URLSearchParams, values: Record<string, string | null>, view: ActivityView): string {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(values)) {
    if (value === null) next.delete(key);
    else next.set(key, value);
  }
  if (view === "overview" || hasOverviewSettings(next)) next.set("view", view);
  else next.delete("view");
  return next.size ? "?" + next : "";
}
