import { z } from "zod";

const statusSchema = z.object({
  configured: z.boolean(),
  reachable: z.boolean(),
  status: z.string(),
  channels: z.object({
    webhook: z.boolean(),
    email: z.boolean(),
  }),
});

const ruleSchema = z.object({
  id: z.string(),
  user_id: z.string().optional(),
  name: z.string(),
  network: z.string().optional(),
  entities: z.array(z.string()),
  kinds: z.array(z.string()).optional().default([]),
  channel: z.string(),
  destination: z.string(),
  enabled: z.boolean(),
  checkpoint_ledger: z.number().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
  last_evaluated_at: z.string().nullable().optional(),
});

const rulesResponseSchema = z.object({
  rules: z.array(ruleSchema),
  count: z.number().int().nonnegative().optional(),
});

const deliverySchema = z.object({
  id: z.string(),
  rule_id: z.string(),
  rule_name: z.string().optional(),
  event_id: z.string().optional(),
  entity: z.string().optional(),
  kind: z.string().optional(),
  channel: z.string().optional(),
  status: z.string(),
  last_http_status: z.number().nullable().optional(),
  ledger_sequence: z.number().optional(),
  created_at: z.string().optional(),
  delivered_at: z.string().nullable().optional(),
  last_error: z.string().nullable().optional(),
});

const deliveriesResponseSchema = z.object({
  deliveries: z.array(deliverySchema),
  count: z.number().int().nonnegative().optional(),
});

const evaluationOutcomeSchema = z.object({
  rule_id: z.string(),
  status: z.string(),
  previous_checkpoint: z.number().optional(),
  new_checkpoint: z.number().optional(),
  events_evaluated: z.number().int().nonnegative().default(0),
  deliveries_triggered: z.number().int().nonnegative().default(0),
  deliveries_succeeded: z.number().int().nonnegative().default(0),
  deliveries_failed: z.number().int().nonnegative().default(0),
  deliveries_deduped: z.number().int().nonnegative().optional().default(0),
  reason: z.string().nullable().optional(),
});

export type AlertsStatus = z.infer<typeof statusSchema>;
export type AlertRule = z.infer<typeof ruleSchema>;
export type AlertDelivery = z.infer<typeof deliverySchema>;
export type AlertEvaluationOutcome = z.infer<typeof evaluationOutcomeSchema>;

export interface CreateAlertRuleInput {
  name: string;
  entities: string[];
  kinds?: string[];
  channel: "webhook";
  destination: string;
  consent_given: true;
  consent_source?: string;
}

export interface UpdateAlertRuleInput {
  enabled?: boolean;
  name?: string;
  entities?: string[];
  kinds?: string[];
  destination?: string;
}

async function readApiJson<T>(url: string, init: RequestInit | undefined, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store" });
  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`Alerts endpoint returned invalid JSON (${response.status}).`);
    }
  }
  if (!response.ok) {
    const detail = parsed && typeof parsed === "object" && "detail" in parsed && typeof (parsed as { detail?: unknown }).detail === "string"
      ? (parsed as { detail: string }).detail
      : `Alerts request failed (${response.status}).`;
    throw new Error(detail);
  }
  return schema.parse(parsed);
}

export const fetchAlertsStatus = () => readApiJson("/api/alerts/status", undefined, statusSchema);
export const fetchAlertRules = () => readApiJson("/api/alerts/rules", undefined, rulesResponseSchema);
export const fetchAlertDeliveries = (limit = 25) =>
  readApiJson(`/api/alerts/deliveries?limit=${Math.max(1, Math.min(100, Math.trunc(limit)))}`, undefined, deliveriesResponseSchema);

export const createAlertRule = (input: CreateAlertRuleInput) =>
  readApiJson(
    "/api/alerts/rules",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) },
    z.object({ rule: ruleSchema, unsubscribe_url: z.string().optional() }),
  );

export const updateAlertRule = (id: string, input: UpdateAlertRuleInput) =>
  readApiJson(
    `/api/alerts/rules/${encodeURIComponent(id)}`,
    { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(input) },
    ruleSchema,
  );

export const deleteAlertRule = async (id: string): Promise<void> => {
  const response = await fetch(`/api/alerts/rules/${encodeURIComponent(id)}`, { method: "DELETE", cache: "no-store" });
  if (response.status === 204 || response.ok) return;
  let detail = `Failed to delete alert rule (${response.status}).`;
  try {
    const payload = (await response.json()) as { detail?: string };
    if (payload.detail) detail = payload.detail;
  } catch {
    // Keep status error.
  }
  throw new Error(detail);
};

export const evaluateAlertRule = (id: string) =>
  readApiJson(
    `/api/alerts/rules/${encodeURIComponent(id)}/evaluate`,
    { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
    evaluationOutcomeSchema,
  );
