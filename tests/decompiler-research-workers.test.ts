import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

const release = new URL("../public/decompiler/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", release), "utf8"));
const engine = fileURLToPath(new URL(manifest.file, release));
const input = fileURLToPath(new URL("fixtures/contract-harvest.wasm", import.meta.url));
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const hash = sha(readFileSync(input));

function fixture(t: TestContext) {
  const scratch = mkdtempSync(join(tmpdir(), "stellarchain-worker-pins-"));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const workerData = { input, hash, engine, engineHash: manifest.sha256, version: manifest.version, output: join(scratch, "analysis") };
  const replace = (name: "input" | "engine") => {
    const bytes = Buffer.concat([readFileSync(workerData[name]), Buffer.from([0, 2, 1, 121])]);
    assert.ok(WebAssembly.validate(bytes));
    const path = join(scratch, name + ".wasm");
    writeFileSync(path, bytes);
    return { ...workerData, [name]: path };
  };
  return { workerData, replace };
}

type Reply = { ok: boolean; error?: string; result?: { hash: string }; instructions?: { sourceSha256: string }; viewer?: { ok: boolean } };

function runWorker(file: string, workerData: ReturnType<typeof fixture>["workerData"]) {
  return new Promise<Reply>((resolve, reject) => {
    const worker = new Worker(new URL(`../scripts/${file}`, import.meta.url), { workerData, execArgv: [] });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", code => reject(Error(`Research worker exited ${code} without a result`)));
  });
}

for (const file of ["decompiler-roundtrip-worker.mjs", "check-top-contracts-worker.mjs"]) {
  test(`${file} accepts the pinned engine and input`, async t => {
    const { workerData } = fixture(t);
    const result = await runWorker(file, workerData);
    assert.equal(result.ok, true, result.error);
    if (result.result) assert.equal(result.result.hash, hash);
    else {
      assert.equal(result.viewer?.ok, true);
      const code = readFileSync(join(workerData.output, "instructions/src/lib.rs"));
      assert.equal(result.instructions?.sourceSha256, sha(code));
    }
  });

  for (const [name, error] of [["input", "Input hash changed"], ["engine", "Engine hash changed"]] as const) {
    test(`${file} rejects a replaced ${name} before reporting decompilation`, async t => {
      const { workerData, replace } = fixture(t);
      assert.deepEqual(await runWorker(file, replace(name)), { ok: false, error });
      assert.equal(existsSync(workerData.output), false);
    });
  }
}
