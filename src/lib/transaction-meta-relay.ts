import { z } from "zod";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { retryDelay } from "./request-control";
import { isTransactionHash } from "./transaction-identity";
import { parseTransactionMetaWitness } from "./transaction-meta-witness";
import { fetchWithoutRedirects } from "./provider-fetch";

const MAX_BYTES = 6 * 1024 * 1024;
const DEADLINE_MS = 8_000;
const MAX_PENDING = 4;
const responseHeaders = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const problem = (status: number, detail: string, headers?: Record<string, string>) =>
  Response.json({ detail }, { status, headers: { ...responseHeaders, ...headers } });
const envelope = z.object({ jsonrpc: z.literal("2.0"), id: z.literal(1), result: z.record(z.string(), z.unknown()) });

async function readJson(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.body || Number(response.headers.get("content-length")) > MAX_BYTES ||
      !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
    void response.body?.cancel().catch(() => {});
    return null;
  }
  signal.throwIfAborted();
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > MAX_BYTES) throw new Error("Transaction metadata exceeds the response limit.");
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

/** Only a fixed, read-only getTransaction method reaches the selected Orion RPC. */
export function createTransactionMetaRelay(fetcher: typeof fetch = fetch, now: () => number = Date.now) {
  let pending = 0, cooldownUntil = 0;
  const limited = (ms: number) => problem(429, "Transaction metadata reads are busy. Try again shortly.", {
    "retry-after": String(Math.max(1, Math.ceil(ms / 1000))),
  });
  return async function read(request: Request, hash: string, epochSignal?: AbortSignal) {
    if (request.method !== "GET" || !isTransactionHash(hash) || new URL(request.url).search) {
      return problem(400, "Send an exact transaction hash without query parameters.");
    }
    if (cooldownUntil > now()) return limited(cooldownUntil - now());
    if (pending >= MAX_PENDING) return limited(1000);
    pending++;
    const timeout = AbortSignal.timeout(DEADLINE_MS);
    const signal = AbortSignal.any(epochSignal ? [request.signal, timeout, epochSignal] : [request.signal, timeout]);
    try {
      const result = await fetchWithoutRedirects(fetcher, ORION_ORIGIN + "/rpc", {
        method: "POST", signal, cache: "no-store",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: { hash: hash.toLowerCase() } }),
      });
      if (!result.ok) {
        void result.body?.cancel().catch(() => {});
        if (result.status !== 429) return problem(503, "Orion transaction metadata is temporarily unavailable.");
        const received = now();
        cooldownUntil = Math.max(cooldownUntil, received + retryDelay(0, 429, result.headers.get("retry-after") ?? undefined, received));
        return limited(cooldownUntil - received);
      }
      const wire = envelope.safeParse(await readJson(result, signal));
      if (wire.success && wire.data.result.status === "NOT_FOUND") return problem(404, "Orion retained no metadata for this transaction.");
      const witness = wire.success ? parseTransactionMetaWitness(wire.data.result, hash) : null;
      return witness ? Response.json(witness, { headers: responseHeaders })
        : problem(502, "Orion returned invalid transaction metadata evidence.");
    } catch {
      return timeout.aborted ? problem(504, "The transaction metadata read timed out.")
        : problem(502, "Orion transaction metadata is unavailable.");
    } finally {
      pending--;
    }
  };
}
