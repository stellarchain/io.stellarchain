import { isLedgerSequence } from "./ledger-sequence";
import { EXPLORER_NETWORK, IS_MAINNET } from "./orion-origin.mjs";
import { fetchWithoutRedirects } from "./provider-fetch";

const VERIFY_INTERVAL = 15_000;
const RETRY_INTERVAL = 5_000;
const RESPONSE_LIMIT = 128 * 1024;
const CHECKPOINT_INTERVAL = 16_384; // About one day of five-second ledger closes.

export interface VerifiedOrionEpoch {
  readonly token: string;
  readonly signal: AbortSignal;
}

export type OrionEpochReader = () => Promise<VerifiedOrionEpoch | null>;

type Anchor = { sequence: number; hash: string };
const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : undefined;

function readAnchor(value: unknown, sequence: number): Anchor | null {
  const record = object(value);
  if (record?.sequence !== sequence || typeof record.hash !== "string" || !/^[a-f0-9]{64}$/.test(record.hash)) return null;
  if (record.id !== undefined && record.id !== record.hash) return null;
  return { sequence, hash: record.hash };
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok || !response.body || !/^application\/(?:[\w.+-]+\+)?json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
    void response.body?.cancel().catch(() => {});
    throw Error("Orion history witness is unavailable.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      bytes += value.byteLength;
      if (bytes > RESPONSE_LIMIT) throw Error("Orion history witness exceeds its response limit.");
      body += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export function createOrionEpochVerifier(
  network: { origin: string; networkPassphrase: string },
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): OrionEpochReader {
  let anchor: Anchor | null = null;
  let active: VerifiedOrionEpoch | null = null;
  let controller: AbortController | undefined;
  let expires = 0;
  let pending: Promise<VerifiedOrionEpoch | null> | undefined;

  const get = (path: string) => fetchWithoutRedirects(fetcher, new URL(path, network.origin), {
    headers: { accept: "application/json", "cache-control": "no-cache" },
    cache: "no-store", signal: AbortSignal.timeout(5000),
  });
  const exactAnchor = async (sequence: number) => {
    const observed = readAnchor(await readJson(await get(`/ledgers/${sequence}`)), sequence);
    if (!observed) throw Error("Orion retained history checkpoint is invalid.");
    return observed;
  };

  const verify = async () => {
    const root = object(await readJson(await get("/")));
    const elder = root?.history_elder_ledger, tip = root?.history_latest_ledger;
    if (root?.network_passphrase !== network.networkPassphrase || !isLedgerSequence(elder) || !isLedgerSequence(tip) || elder > tip) {
      throw Error("Orion network identity is unavailable.");
    }

    // Separate Workers can choose the same checkpoint as the rolling lower bound moves.
    const checkpoint = Math.floor(tip / CHECKPOINT_INTERVAL) * CHECKPOINT_INTERVAL;
    if (checkpoint >= elder) return exactAnchor(checkpoint);

    // Short windows after a reset may not contain an aligned checkpoint yet.
    const pinned = anchor;
    if (pinned && elder <= pinned.sequence && pinned.sequence <= tip) {
      const response = await get(`/ledgers/${pinned.sequence}`);
      if (response.status === 404 || response.status === 410) {
        void response.body?.cancel().catch(() => {});
        if (pinned.sequence === elder) throw Error("Orion earliest retained ledger is unavailable.");
      } else {
        const retained = readAnchor(await readJson(response), pinned.sequence);
        if (!retained) throw Error("Orion earliest retained ledger is invalid.");
        if (retained.hash === pinned.hash || pinned.sequence === elder) return retained;
      }
    }
    // Seek the root's exact lower bound. The ascending archive can be unavailable
    // while this ledger is retained, and its first row can move after the root read.
    return exactAnchor(elder);
  };

  return async () => {
    if (expires > now()) return active;
    pending ??= verify().then(observed => {
      anchor = observed;
      const token = `${observed.sequence}.${observed.hash}`;
      if (!active || active.token !== token) {
        controller?.abort();
        controller = new AbortController();
        active = { token, signal: controller.signal };
      }
      expires = now() + VERIFY_INTERVAL;
      return active;
    }).catch(() => {
      controller?.abort();
      active = null;
      expires = now() + RETRY_INTERVAL;
      return null;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

// Next may load route entries independently in the same server process.
const processScope = globalThis as typeof globalThis & { [key: symbol]: OrionEpochReader | undefined };
const readerKey = Symbol.for(`stellarchain.orion-epoch.${EXPLORER_NETWORK.id}`);
export const readOrionEpoch = IS_MAINNET ? null : (processScope[readerKey] ??= createOrionEpochVerifier(EXPLORER_NETWORK));

export const orionEpochUnavailable = () => Response.json(
  { detail: `Orion ${EXPLORER_NETWORK.label} retained history could not be verified. Try again shortly.` },
  { status: 503, headers: { "cache-control": "no-store" } },
);

export const orionEpochConflict = (detail = "Orion retained history changed. Refresh this Explorer tab.") => Response.json(
  { detail },
  { status: 409, headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" } },
);
