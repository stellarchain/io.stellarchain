import { runEngineViews, analyseViews, validateResult } from "./runtime.mjs?v=2";

async function database() {
  return new Promise((resolve) => {
    const request = indexedDB.open("stellarchain-decompilation-v1", 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore("results", {
        keyPath: "key",
      });
      store.createIndex("storedAt", "storedAt");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => resolve(null);
  });
}
async function readResult(key) {
  let db;
  try {
    db = await database();
    if (!db) return null;
    return await new Promise((resolve) => {
      const request = db.transaction("results").objectStore("results").get(key);
      request.onsuccess = () => resolve(request.result?.result ?? null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}
async function storeResult(key, result) {
  let db;
  try {
    db = await database();
    if (!db) return;
    await new Promise((resolve) => {
      const tx = db.transaction("results", "readwrite"),
        store = tx.objectStore("results");
      store.put({ key, result, storedAt: Date.now() });
      const count = store.count();
      count.onsuccess = () => {
        let excess = count.result - 8;
        if (excess <= 0) return;
        const cursor = store.index("storedAt").openCursor();
        cursor.onsuccess = () => {
          if (cursor.result && excess-- > 0) {
            cursor.result.delete();
            cursor.result.continue();
          }
        };
      };
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
  } catch {
    /* Private browsing/quota failures must not block the result. */
  } finally {
    db?.close();
  }
}
const digest = async (bytes) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");

self.onmessage = async ({ data }) => {
  const { runId, hash, manifest, bytes, force } = data;
  const send = (type, payload = {}) =>
    self.postMessage({ runId, type, ...payload });
  try {
    send("progress", { stage: 0, completed: 0, total: 0 });
    if (
      !/^[a-f0-9]{64}$/.test(hash) ||
      !manifest ||
      !/^engine-[a-f0-9]{16}\.wasm$/.test(manifest.file) ||
      !/^[a-f0-9]{64}$/.test(manifest.sha256)
    )
      throw Error("Invalid decompilation identity.");
    if (
      !(bytes instanceof ArrayBuffer) ||
      bytes.byteLength > 3 * 1024 * 1024 ||
      (await digest(bytes)) !== hash
    )
      throw Error("Contract bytes do not match the deployed code hash.");
    const version = manifest.version + "+" + manifest.sha256.slice(0, 16),
      key = version + ":" + hash;
    const previous = !force && (await readResult(key));
    if (previous && validateResult(previous, hash, version)) {
      send("result", { result: previous, cached: true });
      return;
    }
    send("progress", { stage: 0, completed: 0, total: manifest.bytes });
    const response = await fetch("/decompiler/" + manifest.file);
    if (!response.ok)
      throw Error(
        "The decompiler could not load. Check your connection and retry.",
      );
    const chunks = [];
    let received = 0;
    if (!response.body)
      throw Error("The decompiler download is unavailable. Retry.");
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > manifest.bytes) {
        await reader.cancel();
        throw Error("Decompiler download has an unexpected size.");
      }
      chunks.push(value);
      send("progress", {
        stage: 0,
        completed: received,
        total: manifest.bytes,
      });
    }
    const engineBytes = new Uint8Array(received);
    let offset = 0;
    for (const part of chunks) {
      engineBytes.set(part, offset);
      offset += part.length;
    }
    if (
      engineBytes.length !== manifest.bytes ||
      (await digest(engineBytes)) !== manifest.sha256
    )
      throw Error(
        "Decompiler integrity check failed. Reload the page before retrying.",
      );
    send("progress", {
      stage: 0,
      completed: manifest.bytes,
      total: manifest.bytes,
    });
    const started = performance.now();
    const views = await runEngineViews(engineBytes, new Uint8Array(bytes), (event) =>
      send("progress", event),
    );
    const result = {
      ...analyseViews(views, hash, version),
      computeMs: Math.round(performance.now() - started),
    };
    await storeResult(key, result);
    send("result", { result, cached: false });
  } catch (error) {
    const message =
      error instanceof WebAssembly.RuntimeError
        ? "This contract reached an unsupported reconstruction or the browser memory limit. Inspect the deployed WASM for the exact artifact."
        : (error?.message ?? "Contract decompilation failed.");
    send("error", { error: message });
  }
};
