export const ORION_NODE_HEADER = "x-orion-node";

export function isBeforeHistoryProblem(body: unknown): boolean {
  if (!body || typeof body !== "object" || !("type" in body)) return false;
  return body.type === "https://orion.stellarchain.io/horizon-errors/before_history" ||
    body.type === "https://stellar.org/horizon-errors/before_history";
}

export function readOrionNode(value: unknown): string | undefined {
  // Orion publishes these names with its Mainnet responses.
  if (value === "orion-fra1-primary" || value === "orion-nyc3-replica") return value;
}
