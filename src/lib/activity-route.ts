import type { ActivitySection } from "./activity-overview";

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

/** Explicit tabs take precedence over legacy links that select records with a filter. */
export function activityView(params: Pick<URLSearchParams, "get" | "has">, section: ActivitySection): "overview" | "records" {
  const view = params.get("view");
  if (view === "overview" || view === "records") return view;
  const legacyRecords = section === "operations"
    ? operationRecordFamily(params.get("family")) !== null
    : params.has("result") || params.has("family");
  return legacyRecords ? "records" : "overview";
}
