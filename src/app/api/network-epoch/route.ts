import { orionEpochUnavailable, readOrionEpoch } from "@/lib/network-epoch-relay";

export async function GET() {
  const headers = { "cache-control": "no-store" };
  if (!readOrionEpoch) return Response.json({ detail: "Network history is fixed on Mainnet." }, { status: 404, headers });
  const epoch = await readOrionEpoch();
  return epoch ? Response.json({ epoch: epoch.token }, { headers }) : orionEpochUnavailable();
}
