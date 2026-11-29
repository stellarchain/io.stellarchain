import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const fixtureRoot = fileURLToPath(new URL("../tests/fixtures/decompiler/", import.meta.url));
export const fixtureManifestPath = join(fixtureRoot, "manifest.json");
export const fixtureDigest = bytes => createHash("sha256").update(bytes).digest("hex");

export function readFixtureManifest() {
  const manifest = JSON.parse(readFileSync(fixtureManifestPath, "utf8"));
  if (manifest?.formatVersion !== 1 || !Array.isArray(manifest.files) || !manifest.files.length)
    throw Error("Invalid decompiler fixture manifest");
  const entries = new Map();
  for (const entry of manifest.files) {
    const path = entry?.path;
    if (typeof path !== "string" || !/^[a-zA-Z0-9_./-]+\.(wasm|rs|json)$/.test(path)
        || path.split("/").some(part => !part || part === "." || part === "..") || entries.has(path))
      throw Error("Invalid or duplicate decompiler fixture path");
    entries.set(path, entry);
  }
  return { manifest, entries };
}

export function verifyFixtureDigest(entry, bytes) {
  const sha256 = fixtureDigest(bytes);
  if (sha256 !== entry.sha256 || bytes.length !== entry.bytes)
    throw Error("Decompiler fixture digest mismatch: " + entry.path);
  return sha256;
}
