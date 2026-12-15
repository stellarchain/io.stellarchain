import { rateLimiterBinding } from "@/lib/cloudflare-rate-limiter";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { relayPageView } from "@/lib/page-view-relay";

export async function POST(request: Request) {
  if (!IS_MAINNET) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return relayPageView(request, rateLimiterBinding("BROWSER_ERROR_RATE_LIMITER"));
}
