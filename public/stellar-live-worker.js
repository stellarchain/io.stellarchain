// One pair of Horizon streams per origin, independent of tab timers/rendering.
// Increment the client URL/name version when its protocol or lifecycle changes.
const clients = new Map();
const feeds = {
  ledgers: { limit: 60, records: new Map(), state: "connecting", cursor: "now", source: null, lastEventAt: 0 },
  transactions: { limit: 120, records: new Map(), state: "connecting", cursor: "now", source: null, lastEventAt: 0 },
};
const fields = {
  ledgers: ["id", "paging_token", "sequence", "hash", "closed_at", "successful_transaction_count", "failed_transaction_count", "operation_count", "tx_set_operation_count", "max_tx_set_size", "base_fee_in_stroops", "base_reserve_in_stroops", "protocol_version", "header_xdr"],
  transactions: ["id", "paging_token", "hash", "ledger", "successful", "source_account", "fee_charged", "operation_count", "created_at"],
};
let timer = null;
let dirty = false;
let received = 0;
let lastLedgerAt = 0;
const hasVisibleClients = () => [...clients.values()].some(Boolean);

function syncFeeds() {
  if (!hasVisibleClients()) {
    clearInterval(timer);
    timer = null;
    for (const feed of Object.values(feeds)) {
      feed.source?.close();
      feed.source = null;
      feed.state = "connecting";
    }
  } else if (!timer) {
    open("ledgers");
    open("transactions");
    timer = setInterval(flush, 1000);
  }
}

function batch() {
  const records = (feed) => [...feed.records.values()].sort((a, b) => {
    const left = BigInt(a.paging_token), right = BigInt(b.paging_token);
    return left === right ? 0 : left > right ? -1 : 1;
  });
  return { type: "batch", ledgers: records(feeds.ledgers), transactions: records(feeds.transactions),
    ledgerState: feeds.ledgers.state, transactionState: feeds.transactions.state, lastLedgerAt, received };
}

function send(port, message) {
  try { port.postMessage(message); } catch { disconnect(port); }
}

function open(name) {
  if (!hasVisibleClients()) return;
  const feed = feeds[name];
  feed.source?.close();
  const params = new URLSearchParams({ cursor: feed.cursor, order: "asc", limit: "200" });
  if (name === "transactions") params.set("include_failed", "true");
  const source = new EventSource(`/api/horizon/${name}?${params}`);
  feed.source = source;
  feed.lastEventAt = Date.now();
  feed.state = "connecting";
  dirty = true;
  source.onmessage = (event) => {
    if (feed.source !== source) return;
    let raw;
    try { raw = JSON.parse(event.data); } catch { return; }
    if (!raw || typeof raw.id !== "string" || !/^\d+$/.test(raw.paging_token)) return;
    // Exclude envelopes/links: other tabs only need these small display records. A ledger keeps its
    // header (about 600 characters): it is the one place that names the validator that led the close.
    const record = Object.fromEntries(fields[name].map(key => [key, raw[key]]));
    if (name === "ledgers") {
      if (!feed.records.has(record.id)) received++;
      lastLedgerAt = Date.now();
    }
    feed.records.delete(record.id);
    feed.records.set(record.id, record);
    while (feed.records.size > feed.limit) feed.records.delete(feed.records.keys().next().value);
    feed.cursor = record.paging_token;
    feed.lastEventAt = Date.now();
    feed.state = "live";
    dirty = true;
  };
  source.onerror = () => {
    if (feed.source !== source) return;
    feed.state = "reconnecting";
    dirty = true;
    // EventSource retries automatically, including Last-Event-ID.
  };
  source.addEventListener("close", () => {
    if (feed.source === source && clients.size) open(name);
  });
}

function flush() {
  if (!hasVisibleClients()) return;
  // Match the SDK's stalled-connection watchdog while retaining the latest cursor.
  for (const name of Object.keys(feeds)) {
    if (Date.now() - feeds[name].lastEventAt > 20000) open(name);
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
  }
  received = 0;
  lastLedgerAt = 0;
}

self.onconnect = (event) => {
  const port = event.ports[0];
  port.onmessage = ({ data }) => {
    if (data?.type === "subscribe") {
      if (!clients.size) {
        feeds.ledgers.cursor = data.ledgersCursor || "now";
        feeds.transactions.cursor = data.transactionsCursor || "now";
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
