import { DurableObject } from "cloudflare:workers";
import { addView, interval, retryDelay, sendView, takeView } from "../src/lib/page-delivery.ts";

// A single private Mainnet object shares the provider's budget across all edges.
// Its only RPC input is one fixed label. There is no browser-facing fetch handler.
export class PageCounts extends DurableObject {
  async count(label) {
    const storage = this.ctx.storage;
    const state = storage.kv.get("counts") ?? { pending: [], nextAt: 0, failures: 0 };
    const idle = !state.pending.length;
    if (!addView(state.pending, label, Date.now())) return false;
    storage.kv.put("counts", state);
    if (idle) await storage.setAlarm(Math.max(Date.now(), state.nextAt));
    return true;
  }

  async alarm() {
    const storage = this.ctx.storage;
    const state = storage.kv.get("counts");
    if (!state) return;
    const now = Date.now();
    if (state.nextAt > now) return storage.setAlarm(state.nextAt);
    const view = takeView(state.pending, now);
    if (!view) {
      storage.kv.delete("counts");
      return;
    }

    // Claim before sending. A restart or ambiguous network failure must not
    // replay a possibly accepted count. Wake the remaining labels on failure.
    state.nextAt = now + 10_000;
    storage.kv.put("counts", state);
    await storage.setAlarm(state.nextAt);
    const result = await sendView(view.label).catch(() => ({ status: 0 }));
    // New counts may have arrived during the fetch. Never overwrite them.
    const latest = storage.kv.get("counts");
    const completed = Date.now();
    if (result.status === 429) {
      addView(latest.pending, view.label, completed, view.expires);
      latest.nextAt = completed + retryDelay(result.retryAfter, latest.failures, completed);
      latest.failures++;
    } else {
      latest.failures = 0;
      latest.nextAt = completed + interval;
    }
    console.log({ event: "page_delivery", label: view.label, status: result.status });
    storage.kv.put("counts", latest);
    await storage.setAlarm(latest.nextAt);
  }
}
