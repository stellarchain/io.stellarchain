import { parentPort, workerData } from "node:worker_threads";
import { runEngine, analyseCode } from "../public/decompiler/runtime.mjs";
import { readDecompilerInputs } from "./decompiler-worker-inputs.mjs";
try {
  const started = performance.now();
  const { executable, contract } = await readDecompilerInputs(workerData);
  const code = await runEngine(executable, contract);
  parentPort.postMessage({
    ok: true,
    result: analyseCode(code, workerData.hash, workerData.version),
    computeMs: Math.round(performance.now() - started),
  });
} catch (error) {
  parentPort.postMessage({ ok: false, error: error.message });
}
