import { scValToNative, xdr } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import { exactSimulationCount, parseContractReadRequest, type ContractReadRequest, type ContractReadResult } from "./contract-read";
import { parseCanonicalLedgerSequence } from "./ledger-sequence";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";
import { retryDelay } from "./request-control";
import { fetchWithoutRedirects } from "./provider-fetch";

const MAX_INPUT_BYTES = 512;
const MAX_RESULT_BYTES = 64 * 1024;
const MAX_PENDING = 4;
const DEADLINE_MS = 12_000;
const responseHeaders = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const problem = (status: number, detail: string, headers?: Record<string, string>) =>
  Response.json({ detail }, { status, headers: { ...responseHeaders, ...headers } });
const rateLimited = (remaining: number) => problem(429, "Orion is limiting contract reads. Please try again.", {
  "retry-after": String(Math.ceil(remaining / 1000)),
});

class BodyTooLarge extends Error {}

async function readJson(message: Request | Response, limit: number, signal: AbortSignal): Promise<unknown> {
  signal.throwIfAborted();
  if (!message.body) return null;
  const reader = message.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > limit) throw new BodyTooLarge();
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

const upstreamRead = z.object({
  contract_id: z.string().length(56),
  function: z.enum(["decimals", "balance"]),
  // Orion uses this wire value on all three configured public gateways.
  network: z.literal("public"),
  read_only: z.literal(true),
  submitted: z.literal(false),
  writes: z.literal(false),
  requires_auth: z.literal(false),
  latest_ledger: z.string().max(10),
  as_of: recordedChainTime,
  ok: z.boolean(),
  error: z.string().nullable(),
  result: z.unknown(),
  result_xdr: z.string().max(28).nullable(),
  min_resource_fee: exactSimulationCount.nullable(),
  cost: z.object({ cpu_instructions: exactSimulationCount.nullable(), memory_bytes: exactSimulationCount.nullable() }),
  footprint: z.object({ read_write: z.tuple([]) }),
});

function admitRead(value: unknown, request: ContractReadRequest): ContractReadResult | null {
  const parsed = upstreamRead.safeParse(value);
  if (!parsed.success) return null;
  const read = parsed.data;
  if (read.contract_id !== request.contractId || read.function !== request.function) return null;
  const ledger = parseCanonicalLedgerSequence(read.latest_ledger);
  if (ledger === null) return null;
  const evidence = { contractId: request.contractId, function: request.function, ledger, observedAt: read.as_of };
  if (!read.ok) {
    return read.error && read.result === null && read.result_xdr === null ? { ...evidence, status: "failed" } : null;
  }
  if (read.error !== null || read.result_xdr === null) return null;
  const valueType = request.function === "decimals" ? "u32" : "i128";
  const expected = valueType === "u32" ? "scvU32" : "scvI128";
  const resultXdr = read.result_xdr;
  if (resultXdr.length !== (valueType === "u32" ? 12 : 28)) return null;
  try {
    const decoded = xdr.ScVal.fromXDR(resultXdr, "base64");
    if (decoded.type !== expected || decoded.toXDR("base64") !== resultXdr) return null;
    const exact: unknown = scValToNative(decoded);
    if (valueType === "u32" ? typeof exact !== "number" || exact !== read.result : typeof exact !== "bigint" || String(exact) !== read.result) return null;
    return {
      ...evidence, status: "succeeded", valueType, value: String(exact), resultXdr,
      minResourceFee: read.min_resource_fee, cpuInstructions: read.cost.cpu_instructions, memoryBytes: read.cost.memory_bytes,
    };
  } catch {
    return null;
  }
}

/** Only deterministic network-specific SAC targets and two standard reads reach this Orion endpoint. */
export function createContractReadRelay(fetcher: typeof fetch = fetch, now: () => number = Date.now) {
  let pending = 0;
  let cooldownUntil = 0;
  return async function read(request: Request, epochSignal?: AbortSignal): Promise<Response> {
    if (request.method !== "POST") return problem(405, "Send a typed contract read using POST.", { allow: "POST" });
    if (new URL(request.url).search) return problem(400, "Contract reads accept their arguments in the request body.");
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
      return problem(415, "Send the typed call as JSON.");
    if (pending >= MAX_PENDING)
      return problem(429, "Contract reads are busy. Please try again.", { "retry-after": "1" });

    pending++;
    const deadline = AbortSignal.timeout(DEADLINE_MS);
    const signal = AbortSignal.any(epochSignal ? [request.signal, deadline, epochSignal] : [request.signal, deadline]);
    const timedOut = () => problem(504, "The contract read timed out. Please try again.");
    try {
      let input: unknown;
      try {
        input = await readJson(request, MAX_INPUT_BYTES, signal);
      } catch (error) {
        if (deadline.aborted) return timedOut();
        return error instanceof BodyTooLarge
          ? problem(413, "The contract read exceeds its input limit.")
          : problem(400, "A typed JSON contract read is required.");
      }
      const call = parseContractReadRequest(input);
      if (!call) return problem(400, "Choose decimals or supply a valid account or contract address for balance on a Stellar Asset Contract.");
      const remaining = cooldownUntil - now();
      if (remaining > 0) return rateLimited(remaining);
      const args = call.function === "balance" ? [{ type: "address", value: call.address }] : [];
      const upstream = await fetchWithoutRedirects(fetcher, `${ORION_ORIGIN}/contracts/${call.contractId}/simulate`, {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ function: call.function, args }),
        signal, cache: "no-store",
      });
      if (!upstream.ok) {
        void upstream.body?.cancel().catch(() => {});
        if (upstream.status === 429) {
          const receivedAt = now();
          const delay = retryDelay(0, 429, upstream.headers.get("retry-after") ?? undefined, receivedAt);
          cooldownUntil = Math.max(cooldownUntil, receivedAt + delay);
          return rateLimited(cooldownUntil - receivedAt);
        }
        if (upstream.status === 404) return problem(404, "Orion did not find this Stellar Asset Contract.");
        return problem(503, "Orion contract reads are temporarily unavailable. Please try again.");
      }
      if (upstream.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        void upstream.body?.cancel().catch(() => {});
        return problem(502, "Orion did not return verified evidence for this contract read.");
      }
      let admitted: ContractReadResult | null;
      try {
        admitted = admitRead(await readJson(upstream, MAX_RESULT_BYTES, signal), call);
      } catch {
        admitted = null;
      }
      if (deadline.aborted) return timedOut();
      if (!admitted) return problem(502, "Orion did not return verified evidence for this contract read.");
      return Response.json(admitted, { headers: responseHeaders });
    } catch {
      return deadline.aborted ? timedOut() : problem(503, "Orion contract reads are temporarily unavailable. Please try again.");
    } finally {
      pending--;
    }
  };
}
