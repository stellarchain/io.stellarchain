import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

async function readPinnedWasm(path, hash, label) {
  if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) throw Error(`Invalid ${label.toLowerCase()} hash`);
  const bytes = await readFile(path);
  if (createHash("sha256").update(bytes).digest("hex") !== hash) throw Error(`${label} hash changed`);
  return bytes;
}

/** Both hashes bind the exact buffers consumed by the isolated runtime. */
export async function readDecompilerInputs({ engine, engineHash, input, hash }) {
  const contract = await readPinnedWasm(input, hash, "Input");
  const executable = await readPinnedWasm(engine, engineHash, "Engine");
  return { contract, executable };
}
