import { DurableObject } from "cloudflare:workers";
import { pageBucket } from "../src/lib/page-counts.ts";
import { addView, interval, retryDelay, sendView, takeView } from "../src/lib/page-delivery.ts";

// Emit one minute of aggregate traffic, even if Stats.co was overloaded.
// Logs use route templates. Only the bounded delivery queue needs record paths.
function flushMinute(state, now) {
  if (!state.minute || state.minute.end > now) return;
  console.log(JSON.stringify({
    event: "page_totals", ...state.minute,
    pending: state.pending.length, waitSeconds: Math.max(0, Math.ceil((state.nextAt - now) / 1000)),
  }));
  delete state.minute;
}

function wakeAt(state) {
  const dispatch = state.pending.length ? state.nextAt : Infinity;
  return Math.min(dispatch, state.minute?.end ?? Infinity);
}

// A single private Mainnet object shares the provider's budget across all edges.
// Its only visitor input is one public page path. There is no browser-facing fetch handler.
export class PageCounts extends DurableObject {
  async count(label) {
    const route = pageBucket(label);
    if (!route) return false;
    const storage = this.ctx.storage;
    const alarm = await storage.getAlarm();
    const state = storage.kv.get("counts") ?? { pending: [], nextAt: 0, failures: 0 };
    const now = Date.now();
    flushMinute(state, now);
    state.minute ??= { end: (Math.floor(now / 60_000) + 1) * 60_000, views: {}, overflow: {} };
    const { views, overflow } = state.minute;
    views[route] = (views[route] ?? 0) + 1;
    if (!addView(state.pending, label, now)) overflow[route] = (overflow[route] ?? 0) + 1;
    storage.kv.put("counts", state);
    const wake = Math.max(now, wakeAt(state));
    if (alarm === null || alarm > wake || alarm < now - 10_000) await storage.setAlarm(wake);
    return true;
  }

  // A missed alarm must not leave a busy queue dormant. The alarm handler
  // checks nextAt again and claims a count synchronously before network I/O.
  async checkDelivery() {
    const state = this.ctx.storage.kv.get("counts");
    if (!state) return { pending: 0 };
    const now = Date.now();
    const overdue = state.pending.length > 0 && state.nextAt <= now - 10_000;
    if (overdue) await this.alarm();
    return { pending: state.pending.length, overdue, failures: state.failures,
      waitSeconds: Math.max(0, Math.ceil((state.nextAt - now) / 1000)) };
  }

  async alarm() {
    const storage = this.ctx.storage;
    const state = storage.kv.get("counts");
    if (!state) return;
    const now = Date.now();
    flushMinute(state, now);
    const view = state.nextAt <= now && takeView(state.pending, now);
    if (!view) {
      const wake = wakeAt(state);
      if (Number.isFinite(wake)) {
        storage.kv.put("counts", state);
        return storage.setAlarm(wake);
      }
      if (state.nextAt > now) return storage.setAlarm(state.nextAt);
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
    console.log(JSON.stringify({ event: "page_delivery", label: pageBucket(view.label), status: result.status,
      waitSeconds: Math.ceil((latest.nextAt - completed) / 1000) }));
    storage.kv.put("counts", latest);
    await storage.setAlarm(Math.min(latest.nextAt, latest.minute?.end ?? Infinity));
  }
}

// Scheduled independently of browser traffic. No public endpoint.
const worker = {
  async scheduled(_controller, env) {
    const health = await env.PAGE_COUNTS.getByName("mainnet").checkDelivery();
    console.log(JSON.stringify({ event: "page_health", ...health }));
  },
};

export default worker;
