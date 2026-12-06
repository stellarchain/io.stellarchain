export const ORION_READ_FAILURE_HEADER = "x-orion-read-failure";

// Only the relay's own categories belong in browser telemetry.
const reasons = ["upstream_http", "rate_limit", "invalid_payload", "transport", "timeout", "relay_error"] as const;
export type OrionReadFailure = typeof reasons[number];

export function readOrionReadFailure(value: unknown): OrionReadFailure | undefined {
  return reasons.find(reason => reason === value);
}
