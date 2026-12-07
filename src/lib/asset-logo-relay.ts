import { isAssetLogoHash, storedAssetLogoUrl } from "./asset-logo";
import { fetchWithoutRedirects } from "./provider-fetch";
import { retryDelay } from "./request-control";

const MAX_BYTES = 1024 * 1024;
const DEADLINE_MS = 8_000;
const UNAVAILABLE = "Orion did not return this logo.";
const failureHeaders = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const logoHeaders = {
  // A logo is named by the hash of its bytes, so the answer to a name never changes.
  "cache-control": "public, max-age=31536000, immutable",
  "x-content-type-options": "nosniff",
  "cross-origin-resource-policy": "same-origin",
};
const problem = (status: number, detail: string, headers?: Record<string, string>) =>
  Response.json({ detail }, { status, headers: { ...failureHeaders, ...headers } });

/** The raster format the bytes begin as. Orion's header is not consulted; SVG and markup have no entry. */
function imageType(bytes: Uint8Array): string | null {
  const at = (offset: number, ...signature: number[]) => signature.every((byte, index) => bytes[offset + index] === byte);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x47, 0x49, 0x46, 0x38) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

/** The whole body, or null when there is none or it is larger than a logo may be. */
async function readLogo(response: Response, signal: AbortSignal) {
  if (!response.body || Number(response.headers.get("content-length")) > MAX_BYTES) {
    void response.body?.cancel().catch(() => {});
    return null;
  }
  signal.throwIfAborted();
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  const chunks: Uint8Array[] = [];
  let size = 0;
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (size <= MAX_BYTES) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return join(chunks, size);
      size += value.byteLength;
      chunks.push(value);
    }
    return null;
  } finally {
    cancel();
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

function join(chunks: Uint8Array[], size: number) {
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function sha256Hex(bytes: BufferSource) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

/** The answer as a logo, when its bytes are a raster image and hash to the name asked for. */
async function admitted(upstream: Response, hash: string, signal: AbortSignal) {
  const bytes = await readLogo(upstream, signal);
  const type = bytes && imageType(bytes);
  if (!bytes || !type || await sha256Hex(bytes) !== hash) return problem(502, UNAVAILABLE);
  return new Response(bytes, { headers: { ...logoHeaders, "content-type": type } });
}

/**
 * Serves a logo Orion stored under the SHA-256 of its bytes. The only URL this
 * ever fetches is that name on the Orion origin, and the answer is passed on
 * only when its bytes hash to the name and begin as a PNG, JPEG, GIF or WebP.
 */
export function createAssetLogoRelay(fetcher: typeof fetch = fetch, now: () => number = Date.now) {
  let cooldownUntil = 0;
  const limited = (ms: number) => problem(503, "Asset logos are briefly unavailable. Try again shortly.", {
    "retry-after": String(Math.max(1, Math.ceil(ms / 1000))),
  });
  return async function read(request: Request, hash: string): Promise<Response> {
    if (request.method !== "GET") return problem(405, "Asset logos are read with GET.", { allow: "GET" });
    if (!isAssetLogoHash(hash) || new URL(request.url).search) {
      return problem(400, "Name a logo by the 64 lower-case hexadecimal characters of its SHA-256, without query parameters.");
    }
    if (cooldownUntil > now()) return limited(cooldownUntil - now());
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(DEADLINE_MS)]);
    try {
      const upstream = await fetchWithoutRedirects(fetcher, storedAssetLogoUrl(hash), {
        method: "GET", signal, cache: "no-store", headers: { accept: "image/png, image/jpeg, image/gif, image/webp" },
      });
      if (upstream.status === 200) return await admitted(upstream, hash, signal);
      void upstream.body?.cancel().catch(() => {});
      if (upstream.status === 404) return problem(404, "Orion stores no logo under this name.");
      if (upstream.status !== 429) return problem(502, UNAVAILABLE);
      // Orion asked for a pause: no logo read reaches it until the pause ends.
      const received = now();
      cooldownUntil = Math.max(cooldownUntil, received + retryDelay(0, 429, upstream.headers.get("retry-after") ?? undefined, received));
      return limited(cooldownUntil - received);
    } catch {
      return problem(502, UNAVAILABLE);
    }
  };
}
