import { getCloudflareContext } from "@opennextjs/cloudflare";
import { rateLimiterBinding } from "@/lib/cloudflare-rate-limiter";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { relayPageView } from "@/lib/page-view-relay";

export async function POST(request: Request) {
  if (!IS_MAINNET) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return relayPageView(request, rateLimiterBinding("PAGE_VIEW_RATE_LIMITER"), label => {
    const { PAGE_COUNTS } = getCloudflareContext().env;
    if (!PAGE_COUNTS) return Promise.resolve(false);
    return PAGE_COUNTS.getByName("mainnet").count(label);
  });
}

declare global {
  interface CloudflareEnv {
    PAGE_COUNTS?: { getByName(name: string): { count(label: string): Promise<boolean> } };
  }
}
