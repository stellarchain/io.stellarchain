// One pair of Horizon streams per origin, independent of tab timers/rendering.
// Increment the client URL/name version when its protocol or lifecycle changes.
const clients = new Map();
const epoch = self.location ? new URL(self.location.href).searchParams.get("epoch") : null;
const epochHeader = "x-stellarchain-network-epoch";
const ledgerHash = /^[a-f0-9]{64}$/i;
const watchdogDelay = 45000;
const initialRetryDelay = 3000;
const maxRetryDelay = 20000;
const transientErrorGrace = 8000;
const feeds = {
  ledgers: { limit: 60, records: new Map(), state: "connecting", cursor: "now", source: null, lastEventAt: 0, retryAt: 0, retryDelay: 0, transientErrorAt: 0 },
  transactions: { limit: 120, records: new Map(), state: "connecting", cursor: "now", source: null, lastEventAt: 0, retryAt: 0, retryDelay: 0, transientErrorAt: 0 },
};
const fields = {
  ledgers: ["id", "paging_token", "sequence", "hash", "closed_at", "successful_transaction_count", "failed_transaction_count", "operation_count", "tx_set_operation_count", "max_tx_set_size", "base_fee_in_stroops", "base_reserve_in_stroops", "protocol_version", "header_xdr"],
  transactions: ["id", "paging_token", "hash", "ledger", "successful", "source_account", "fee_charged", "operation_count", "created_at"],
};
const nullableLedgerObservations = new Set(["tx_set_operation_count", "max_tx_set_size", "header_xdr"]);
let timer = null;
let dirty = false;
let received = 0;
let lastLedgerAt = 0;
const hasVisibleClients = () => [...clients.values()].some(Boolean);
const isCursor = value => typeof value === "string" && /^\d+$/.test(value);

function stopFeed(feed) {
  feed.source?.close();
  feed.source = null;
  feed.retryAt = 0;
  feed.verification?.abort();
  feed.verification = null;
}

function syncFeeds() {
  if (!hasVisibleClients()) {
    clearInterval(timer);
    timer = null;
    for (const feed of Object.values(feeds)) {
      stopFeed(feed);
      feed.state = "connecting";
    }
  } else if (!timer) {
    open("ledgers");
    open("transactions");
    timer = setInterval(flush, 1000);
  }
}

function retain(feed, entry) {
  feed.records.set(entry.record.id, entry);
  if (feed.records.size <= feed.limit) return true;
  let oldest = entry;
  for (const candidate of feed.records.values()) {
    if (candidate.token < oldest.token) oldest = candidate;
  }
  feed.records.delete(oldest.record.id);
  return oldest !== entry;
}

function batch() {
  const records = (feed) => [...feed.records.values()]
    .sort((a, b) => a.token === b.token ? 0 : a.token > b.token ? -1 : 1)
    .map(entry => entry.record);
  return { type: "batch", ledgers: records(feeds.ledgers), transactions: records(feeds.transactions),
    ledgerState: feeds.ledgers.state, transactionState: feeds.transactions.state, lastLedgerAt, received };
}

function send(port, message) {
  try { port.postMessage(message); } catch { disconnect(port); }
}

function open(name, seamless = false) {
  if (!hasVisibleClients()) return;
  const feed = feeds[name];
  stopFeed(feed);
  const params = new URLSearchParams({ cursor: feed.cursor, order: "asc", limit: "200" });
  if (name === "transactions") params.set("include_failed", "true");
  if (epoch) params.set("explorer_epoch", epoch);
  const source = new EventSource(`/api/orion/${name}?${params}`);
  const verification = epoch && name === "ledgers" ? new AbortController() : null;
  feed.source = source;
  feed.verification = verification;
  feed.lastEventAt = Date.now();
  feed.transientErrorAt = 0;
  if (!seamless || feed.state !== "live") feed.state = "connecting";
  dirty = true;
  function resetRetry() {
    feed.retryAt = 0;
    feed.retryDelay = 0;
  }

  function markLive() {
    resetRetry();
    feed.transientErrorAt = 0;
    feed.lastEventAt = Date.now();
    feed.state = "live";
    dirty = true;
  }

  function admit(raw) {
    const token = BigInt(raw.paging_token);
    const previous = feed.records.get(raw.id);
    if (previous && token !== previous.token) return;
    // Keep only display fields. A sparse replay cannot erase earlier evidence.
    // For optional closed-ledger observations, null also means unreported.
    const record = Object.fromEntries(fields[name].map(key => {
      const value = Object.hasOwn(raw, key) ? raw[key] : undefined;
      const missing = value === undefined || (value === null && nullableLedgerObservations.has(key));
      return [key, missing ? previous?.record[key] : value];
    }));
    const retained = retain(feed, { token, record });
    if (name === "ledgers" && !previous && retained) received++;
    const advanced = feed.cursor === "now" || token > BigInt(feed.cursor);
    if (advanced) feed.cursor = raw.paging_token;
    markLive();
    if (name === "ledgers" && advanced) {
      lastLedgerAt = feed.lastEventAt;
    }
  }

  // Sandbox replay events are lookup hints. Only the same-origin witness
  // supplies fields or advances the verified reconnect cursor.
  const pending = new Map();
  let draining = false;
  async function verifyPending() {
    if (draining) return;
    draining = true;
    try {
      while (feed.source === source && pending.size) {
        const [sequence, hint] = pending.entries().next().value;
        pending.delete(sequence);
        try {
          const response = await fetch(`/api/orion/ledgers/${sequence}`, {
            headers: { [epochHeader]: epoch },
            signal: AbortSignal.any([verification.signal, AbortSignal.timeout(10000)]),
            redirect: "error",
          });
          if (!response.ok || response.headers.get(epochHeader) !== epoch) {
            void response.body?.cancel().catch(() => {});
            continue;
          }
          const record = await response.json();
          if (feed.source === source && record?.sequence === sequence &&
              record.id === hint.id && record.hash === hint.hash && record.paging_token === hint.paging_token) admit(record);
        } catch {
          // A later notification or the existing reconnect watchdog can recover.
        }
      }
    } finally {
      draining = false;
    }
  }

  // A quiet network may have no transactions to replay after a successful open.
  source.onopen = () => {
    if (feed.source !== source) return;
    feed.lastEventAt = Date.now();
    feed.transientErrorAt = 0;
    if (name === "transactions") markLive();
    else resetRetry();
  };
  source.addEventListener("heartbeat", () => {
    if (feed.source !== source) return;
    resetRetry();
    feed.transientErrorAt = 0;
    feed.lastEventAt = Date.now();
  });
  source.onmessage = (event) => {
    if (feed.source !== source) return;
    let raw;
    try { raw = JSON.parse(event.data); } catch { return; }
    if (!raw || typeof raw.id !== "string" || !isCursor(raw.paging_token)) return;
    if (!verification) {
      admit(raw);
      return;
    }
    const { sequence, hash, id, paging_token } = raw;
    if (!Number.isInteger(sequence) || sequence < 1 || sequence > 0xffffffff ||
        typeof hash !== "string" || !ledgerHash.test(hash) || paging_token.length > 20) return;
    pending.set(sequence, { hash, id, paging_token });
    if (pending.size > feed.limit) pending.delete(pending.keys().next().value);
    void verifyPending();
  };
  source.onerror = () => {
    if (feed.source !== source) return;
    // CONNECTING is a native retry; grace briefly before flashing "reconnecting".
    // CLOSED needs a fresh source and explicit exponential backoff.
    if (source.readyState === EventSource.CLOSED) {
      feed.state = "reconnecting";
      dirty = true;
      if (!feed.retryAt) {
        feed.retryDelay = Math.min(feed.retryDelay ? feed.retryDelay * 2 : initialRetryDelay, maxRetryDelay);
        feed.retryAt = Date.now() + feed.retryDelay;
      }
      return;
    }
    if (!feed.transientErrorAt) feed.transientErrorAt = Date.now();
  };
  source.addEventListener("close", () => {
    if (feed.source === source && clients.size) open(name, true);
  });
}

function flush() {
  if (!hasVisibleClients()) return;
  // Match the SDK's stalled-connection watchdog while retaining the latest cursor.
  const now = Date.now();
  for (const [name, feed] of Object.entries(feeds)) {
    if (feed.transientErrorAt && feed.state !== "reconnecting" && now - feed.transientErrorAt >= transientErrorGrace) {
      feed.state = "reconnecting";
      dirty = true;
    }
    if (feed.retryAt ? now >= feed.retryAt : now - feed.lastEventAt > watchdogDelay) open(name);
  }
  if (!dirty) return;
  dirty = false;
  const message = batch();
  for (const [port, visible] of clients) if (visible) send(port, message);
}

function disconnect(port) {
  clients.delete(port);
  port.close();
  syncFeeds();
  if (clients.size) return;
  for (const feed of Object.values(feeds)) {
    feed.records.clear();
    feed.retryDelay = 0;
  }
  received = 0;
  lastLedgerAt = 0;
}

self.onconnect = (event) => {
  const port = event.ports[0];
  port.onmessage = ({ data }) => {
    if (data?.type === "subscribe") {
      if (!clients.size) {
        feeds.ledgers.cursor = isCursor(data.ledgersCursor) ? data.ledgersCursor : "now";
        feeds.transactions.cursor = isCursor(data.transactionsCursor) ? data.transactionsCursor : "now";
      }
      clients.set(port, data.visible !== false);
      syncFeeds();
      send(port, { type: "ready" });
      if (clients.get(port)) send(port, batch());
    } else if (data?.type === "visibility" && clients.has(port)) {
      clients.set(port, data.visible === true);
      syncFeeds();
      if (data.visible) send(port, batch());
    } else if (data?.type === "disconnect") disconnect(port);
  };
  port.onmessageerror = () => disconnect(port);
  port.start();
};
