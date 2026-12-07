import { getCloudflareContext } from "@opennextjs/cloudflare";

/** A Workers rate-limit binding as a permit function, or undefined outside Workers or when it is not bound. */
export function rateLimiterBinding(name: string): ((key: string) => Promise<boolean>) | undefined {
  let binding: unknown;
  try {
    binding = (getCloudflareContext().env as Record<string, unknown>)[name];
  } catch {
    return undefined;
  }
  if (!binding || typeof binding !== "object" || !("limit" in binding) || typeof binding.limit !== "function") return undefined;
  const limiter = binding as { limit(input: { key: string }): Promise<unknown> };
  return async key => {
    const decision = await limiter.limit({ key });
    return Boolean(decision && typeof decision === "object" && "success" in decision && decision.success === true);
  };
}
