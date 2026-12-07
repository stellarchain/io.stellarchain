import { createAlertsRelay } from "@/lib/alerts-relay";
import { rateLimiterBinding } from "@/lib/cloudflare-rate-limiter";

// Workers isolates do not share memory, so the platform counts changes there.
const relay = createAlertsRelay({ limiter: () => rateLimiterBinding("ALERTS_CHANGE_RATE_LIMITER") });

export { relay as GET, relay as POST, relay as PATCH, relay as DELETE };
