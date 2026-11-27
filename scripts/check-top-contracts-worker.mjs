// Isolated invocation of the exact dependency-free runtime shipped to browsers.
import { parentPort, workerData } from "node:worker_threads";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { runEngineViews, analyseViews } from "../public/decompiler/runtime.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
try {
  const started = performance.now(), stages = new Set();
  const input = new Uint8Array(await readFile(workerData.input));
  if (sha(input) !== workerData.hash) throw Error("Input hash changed");
  const views = await runEngineViews(
    new Uint8Array(await readFile(workerData.engine)), input,
    (progress) => stages.add(progress.stage),
  );
  await mkdir(join(workerData.output, "instructions", "src"), { recursive: true });
  await writeFile(join(workerData.output, "instructions", "src", "lib.rs"), views.code);
  await writeFile(join(workerData.output, "sdk-report.json"), JSON.stringify(views.sdk, null, 2) + "\n");
  if (views.sdk.code !== null) {
    await mkdir(join(workerData.output, "sdk", "src"), { recursive: true });
    await writeFile(join(workerData.output, "sdk", "src", "lib.rs"), views.sdk.code);
  }
  let viewer = { ok: true };
  try { analyseViews(views, workerData.hash, workerData.version); }
  catch (error) { viewer = { ok: false, error: error.message }; }
  parentPort.postMessage({
    ok: true, computeMs: Math.round(performance.now() - started), stages: [...stages], viewer,
    instructions: { sourceSha256: sha(views.code), sourceBytes: Buffer.byteLength(views.code), lines: views.code.split("\n").length },
    sdk: {
      complete: views.sdk.complete, functions: views.sdk.functions,
      recovered: views.sdk.functions.filter((f) => f.recovered).length,
      total: views.sdk.functions.length,
      sourceSha256: views.sdk.code === null ? null : sha(views.sdk.code),
      error: views.sdk.error ?? null,
    },
  });
} catch (error) {
  parentPort.postMessage({ ok: false, error: error.message });
}
