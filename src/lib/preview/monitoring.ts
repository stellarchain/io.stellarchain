// Sample values for the monitoring family's preview widgets. Not chain data.
// See docs/ORION-DATA-REQUIREMENTS.md (R-MON-1) and README.md here.

/** R-MON-1. The kinds of alert rule the service would evaluate. */
export type PreviewAlertKind = "balance" | "payment" | "executable" | "price";

/**
 * R-MON-1. Alert rules as the reader would compose them: a watched record, a
 * condition and a threshold. Subjects are roles, not real records: previews
 * never name a chain entity.
 */
export interface PreviewAlertRule {
  kind: PreviewAlertKind;
  /** What is watched, as a role. */
  subject: string;
  /** The condition, read between the subject and the threshold. */
  condition: string;
  threshold: string;
  /** How often the sample rule fired in the sample week. */
  fired: number;
  enabled: boolean;
}
export const PREVIEW_ALERT_RULES: readonly PreviewAlertRule[] = [
  { kind: "balance", subject: "Treasury account", condition: "XLM balance falls below", threshold: "25,000 XLM", fired: 0, enabled: true },
  { kind: "payment", subject: "Treasury account", condition: "sends a payment above", threshold: "5,000 USDC", fired: 3, enabled: true },
  { kind: "executable", subject: "Router contract", condition: "changes its", threshold: "executable", fired: 1, enabled: true },
  { kind: "price", subject: "Watched market", condition: "moves in an hour by", threshold: "5%", fired: 8, enabled: false },
];

/** R-MON-1. Delivery channels and the sample week's deliveries per channel. */
export interface PreviewAlertChannel {
  id: "email" | "webhook" | "chat" | "push";
  name: string;
  /** Sample deliveries in the sample week. */
  delivered: number;
}
export const PREVIEW_ALERT_CHANNELS: readonly PreviewAlertChannel[] = [
  { id: "email", name: "Email", delivered: 7 },
  { id: "webhook", name: "Webhook", delivered: 12 },
  { id: "chat", name: "Chat", delivered: 4 },
  { id: "push", name: "Push", delivered: 0 },
];
/** R-MON-1. The sample week's delivery record: evaluated, delivered, failed, and the median delay after ledger close. */
export const PREVIEW_ALERT_DELIVERY = { evaluated: 12, delivered: 23, failed: 1, medianDelaySeconds: 9 } as const;
