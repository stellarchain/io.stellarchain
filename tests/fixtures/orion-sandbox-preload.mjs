import { Asset, nativeToScVal } from "@stellar/stellar-sdk/base";
import { ORION_EPOCH_HEADER } from "../../src/lib/network-epoch-wire.mjs";
import { EXPLORER_NETWORK, IS_MAINNET, ORION_ORIGIN } from "../../src/lib/orion-origin.mjs";

if (IS_MAINNET || process.env.PLAYWRIGHT_SANDBOX_FIXTURES !== "1" ||
    process.env.NODE_USE_ENV_PROXY !== "1" || !process.env.PLAYWRIGHT_OUTAGE_PROXY ||
    process.env.HTTPS_PROXY !== process.env.PLAYWRIGHT_OUTAGE_PROXY) {
  throw new Error("Sandbox fixtures require the provider outage runner.");
}

const relayFetch = globalThis.fetch;
const nativeContract = Asset.native().contractId(EXPLORER_NETWORK.networkPassphrase);
const decimalsXdr = nativeToScVal(7, { type: "u32" }).toXDR("base64");
const oldest = 128;
const tip = 150;
const anchorHash = (EXPLORER_NETWORK.id === "testnet" ? "a" : "b").repeat(64);
const alias = "treasury*payments.example";
const fixtureAccount = "GDSRO6H2YM6MC6ZO7KORPJXSTUMBMT3E7MZ66CFVNMUAULFG6G2OP32I";
const denied = () => Response.json({ detail: "No fixture for this Orion request" }, { status: 503 });

// Next still runs its own request wrappers, route handlers and relay admission. Only the
// approved Orion origin is intercepted. The outage proxy continues denying other traffic.
globalThis.fetch = async (input, init) => {
  const request = input instanceof Request ? input : null;
  const url = new URL(request?.url ?? String(input));
  if (url.origin !== ORION_ORIGIN) return relayFetch(input, init);
  const headers = new Headers(init?.headers ?? request?.headers);
  const method = init?.method ?? request?.method ?? "GET";
  const signal = init?.signal ?? request?.signal;
  signal?.throwIfAborted();
  if (headers.has(ORION_EPOCH_HEADER)) return denied();

  if (method === "GET") {
    if (url.pathname === "/" && !url.search) return Response.json({
      network_passphrase: EXPLORER_NETWORK.networkPassphrase,
      history_elder_ledger: oldest, history_latest_ledger: tip,
      core_latest_ledger: tip, current_protocol_version: 30, core_supported_protocol_version: 30,
    });
    const anchor = { sequence: oldest, id: anchorHash, hash: anchorHash };
    if (url.pathname === `/ledgers/${oldest}` && !url.search) return Response.json(anchor);
    if (url.pathname === "/ledgers" && url.search === "?limit=1&order=asc") {
      return Response.json({ _embedded: { records: [anchor] } });
    }
    if (url.pathname === "/federation" && url.searchParams.size === 2 &&
        url.searchParams.get("type") === "name" && url.searchParams.get("q") === alias) {
      return Response.json({
        definition_version: "federation-v1", network: EXPLORER_NETWORK.id, type: "name",
        query: alias, stellar_address: alias, name: "treasury", source_domain: "payments.example",
        account_id: fixtureAccount, outcome: "found", complete: true, reason: null,
        memo_type: "id", memo: "001", reverse_check: { checked: true, status: "unsupported" },
      });
    }
  }

  if (method === "POST" && url.pathname === `/contracts/${nativeContract}/simulate` && !url.search &&
      headers.get("content-type") === "application/json") {
    const body = typeof init?.body === "string" ? init.body : await request?.text();
    if (body !== JSON.stringify({ function: "decimals", args: [] })) return denied();
    return Response.json({
      network: "public", contract_id: nativeContract, function: "decimals",
      latest_ledger: String(tip), as_of: "2026-11-30T00:00:00Z", ok: true,
      read_only: true, submitted: false, writes: false, requires_auth: false,
      result: 7, result_xdr: decimalsXdr, error: null, min_resource_fee: "300",
      cost: { cpu_instructions: "200", memory_bytes: "100" }, footprint: { read_write: [] },
    });
  }
  return denied();
};
