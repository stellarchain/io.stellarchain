import { after } from "next/server";
import { DIRECTORY_SCOPE_ERROR } from "@/lib/directory";
import { createDirectoryRelay } from "@/lib/directory-relay";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { observeApi } from "@/lib/server-monitoring";

// Labels come only from the StellarChain Directory, verified against its manifest.
const relay = createDirectoryRelay();

export const GET = observeApi("/api/directory", async (request: Request) => {
  if (!IS_MAINNET) return Response.json({ detail: DIRECTORY_SCOPE_ERROR }, { status: 404, headers: { "cache-control": "no-store" } });
  return relay(request, after);
});
