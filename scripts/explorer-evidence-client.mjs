import { get } from "node:http";
import { MAX_EVIDENCE_BUNDLE_BYTES, verifyEvidenceBundle } from "../src/lib/evidence-bundle.mjs";
import { ORION_EPOCH_HEADER, ORION_EPOCH_PATH } from "../src/lib/network-epoch-wire.mjs";
import { EXPLORER_NETWORKS } from "../src/lib/orion-origin.mjs";

/** @typedef {(url: URL, options: import('node:http').RequestOptions, response: (value: import('node:http').IncomingMessage) => void) => import('node:http').ClientRequest} SendRequest */

export const evidenceTransactionHash = /^[A-Fa-f0-9]{64}$/;

/** @param {import('node:http').IncomingMessage} response @param {number} limit */
async function readJsonBody(response, limit) {
  if (response.statusCode !== 200) throw new Error(`Explorer evidence request failed (HTTP ${response.statusCode ?? "unknown"}).`);
  if (!/^application\/json(?:;|$)/i.test(response.headers["content-type"] ?? "")) {
    throw new Error("Explorer did not return JSON evidence.");
  }
  if (Number(response.headers["content-length"]) > limit) throw new Error("Evidence exceeds its size limit.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for await (const chunk of response) {
      size += chunk.byteLength;
      if (size > limit) throw new Error("Evidence exceeds its size limit.");
      body += decoder.decode(chunk, { stream: true });
    }
    return body + decoder.decode();
  } catch (error) {
    if (error instanceof TypeError && error.code === "ERR_ENCODING_INVALID_ENCODED_DATA") {
      throw new Error("Explorer evidence is not valid UTF-8.");
    }
    throw error;
  }
}

/** @param {SendRequest} send @param {URL} url @param {import('node:http').RequestOptions} options @param {number} limit @returns {Promise<string>} */
function requestJson(send, url, options, limit) {
  return new Promise((resolve, reject) => {
    const request = send(url, { ...options, agent: false }, response => {
      readJsonBody(response, limit).then(resolve, error => {
        response.destroy();
        reject(error);
      });
    });
    request.once("error", reject);
  });
}

/**
 * Fetch and verify the same receipt published by a local Explorer. The network registry owns
 * ports; explicit direct HTTP requests avoid ambient proxy configuration and redirects.
 * @param {string} network
 * @param {string} hash
 * @param {{signal?: AbortSignal, send?: SendRequest}} [options]
 */
export async function fetchTransactionEvidence(network, hash, { signal, send = get } = {}) {
  if (!Object.hasOwn(EXPLORER_NETWORKS, network)) throw new Error("Choose a Stellar network from mainnet, testnet, or futurenet.");
  if (!evidenceTransactionHash.test(hash)) throw new Error("Supply one exact 64-character transaction hash.");
  const { localPort } = EXPLORER_NETWORKS[/** @type {keyof typeof EXPLORER_NETWORKS} */ (network)];
  const origin = `http://127.0.0.1:${localPort}`;
  const deadline = AbortSignal.timeout(15_000);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const headers = { accept: "application/json" };
  let epoch = null;
  if (network !== "mainnet") {
    const witness = await requestJson(send, new URL(ORION_EPOCH_PATH, origin), { headers, signal: requestSignal }, 2048);
    const { epoch: value } = JSON.parse(witness) ?? {};
    if (typeof value !== "string" || !/^[1-9]\d{0,9}\.[a-f0-9]{64}$/.test(value)) {
      throw new Error("Explorer did not return a valid sandbox history identity.");
    }
    epoch = value;
  }
  const subject = hash.toLowerCase();
  const receipt = await requestJson(send, new URL(`/api/evidence/transactions/${subject}`, origin), {
    headers: { ...headers, ...(epoch && { [ORION_EPOCH_HEADER]: epoch }) }, signal: requestSignal,
  }, MAX_EVIDENCE_BUNDLE_BYTES);
  requestSignal.throwIfAborted();
  const result = await verifyEvidenceBundle(receipt);
  requestSignal.throwIfAborted();
  if (result.payload.kind !== "transaction" || result.payload.network !== network || result.payload.history !== epoch || result.payload.subject !== subject) {
    throw new Error("Evidence does not match the requested transaction, network, or history.");
  }
  return result;
}
