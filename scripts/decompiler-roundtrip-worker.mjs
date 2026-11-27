import { parentPort, workerData } from "node:worker_threads";
import { readFile } from "node:fs/promises";
import { runEngine, analyseCode } from "../public/decompiler/runtime.mjs";
try {
  const started = performance.now();
  const code = await runEngine(
    new Uint8Array(await readFile(workerData.engine)),
    new Uint8Array(await readFile(workerData.input)),
  );
  parentPort.postMessage({
    ok: true,
    result: analyseCode(code, workerData.hash, workerData.version),
    computeMs: Math.round(performance.now() - started),
  });
} catch (error) {
  parentPort.postMessage({ ok: false, error: error.message });
}
