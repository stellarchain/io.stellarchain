import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  readFileSync,
  renameSync,
  rmSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const checkOnly = process.argv.includes("--check");
const dir = new URL("../public/decompiler/", import.meta.url);
const engineRoot = new URL("../tools/soroban-auditor/", import.meta.url);
const lifterRoot = new URL("../tools/stellar-wasm-lifter/", import.meta.url);
const standardRoot = new URL("../tools/wasm2rs/", import.meta.url);
const invalidArtifact = "Invalid decompiler artifact. Run npm run build:decompiler.";
const inventoryFile = "retained-engines.json";
const sha256Pattern = /^[a-f0-9]{64}$/;
const engineFile = (sha256) => `engine-${sha256.slice(0, 16)}.wasm`;
const sha256Of = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sourceLicense = readFileSync(new URL("LICENSE", engineRoot));

function sourceDigest() {
  const hash = createHash("sha256");
  const files = [
    "Cargo.toml",
    "Cargo.lock",
    ".cargo/config.toml",
    ...readdirSync(new URL("src/", engineRoot), { recursive: true })
      .filter((name) => name.endsWith(".rs") || name.endsWith(".json"))
      .map((name) => "src/" + name),
  ].sort();
  for (const file of files)
    hash.update(file + "\0").update(readFileSync(new URL(file, engineRoot)));
  const lifterFiles = [
    "Cargo.toml",
    "Cargo.lock",
    ...readdirSync(new URL("src/", lifterRoot), { recursive: true })
      .filter((name) => /\.(rs|json|txt)$/.test(name))
      .map((name) => "src/" + name),
  ].sort();
  for (const file of lifterFiles)
    hash
      .update("stellar-wasm-lifter/" + file + "\0")
      .update(readFileSync(new URL(file, lifterRoot)));
  const standardFiles = [
    "Cargo.toml",
    ...readdirSync(new URL("src/", standardRoot), { recursive: true })
      .filter((name) => name.endsWith(".rs"))
      .map((name) => "src/" + name),
  ].sort();
  for (const file of standardFiles)
    hash
      .update("wasm2rs/" + file + "\0")
      .update(readFileSync(new URL(file, standardRoot)));
  return hash.digest("hex");
}

function verifyEngine(manifest, bytes) {
  if (
    sha256Of(bytes) !== manifest.sha256 ||
    bytes.length !== manifest.bytes ||
    sourceDigest() !== manifest.sourceSha256
  )
    throw Error(invalidArtifact);
  const compiled = new WebAssembly.Module(bytes);
  // The shipped runtime supplies only this progress callback.
  const unsupported = WebAssembly.Module.imports(compiled).find(({ module, name, kind }) =>
    module !== "env" || name !== "report_progress" || kind !== "function",
  );
  if (unsupported)
    throw Error(`Unsupported decompiler engine import: ${unsupported.module}.${unsupported.name} (${unsupported.kind}). Run npm run build:decompiler.`);
  const exports = new Map(
    WebAssembly.Module.exports(compiled).map(({ name, kind }) => [name, kind]),
  );
  if (
    exports.get("memory") !== "memory" ||
    ["decompile_alloc", "decompile_run", "decompile_free"].some((name) => exports.get(name) !== "function")
  )
    throw Error("Unsupported decompiler engine interface. Run npm run build:decompiler.");
}

function verifyNotices(license, notices, manifest) {
  if (!license.toString("utf8").trim() || !notices.toString("utf8").trim())
    throw Error("Decompiler license notices are empty. Run npm run build:decompiler.");
  if (!license.equals(sourceLicense))
    throw Error("Decompiler LICENSE.txt differs from the source license. Run npm run build:decompiler.");
  if (sha256Of(notices) !== manifest.thirdPartyNoticesSha256)
    throw Error("Decompiler third-party notice digest mismatch. Run npm run build:decompiler.");
}

function readManifest() {
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8"));
  if (
    typeof manifest?.version !== "string" || !manifest.version.trim() ||
    typeof manifest.sha256 !== "string" || !sha256Pattern.test(manifest.sha256) ||
    manifest.file !== engineFile(manifest.sha256) ||
    !Number.isSafeInteger(manifest.bytes) || manifest.bytes < 1
  )
    throw Error(invalidArtifact);
  return manifest;
}

function verifyRetainedEngines(output, active) {
  const inventoryPath = join(output, inventoryFile);
  const entry = lstatSync(inventoryPath, { throwIfNoEntry: false });
  if (!entry) throw Error(`Missing retained decompiler inventory: ${inventoryFile}`);
  const invalid = "Invalid retained decompiler inventory.";
  if (!entry.isFile()) throw Error(invalid);
  const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"));
  if (inventory?.formatVersion !== 1 || !Array.isArray(inventory.engines)) throw Error(invalid);

  const engines = new Map([[active.file, active.sha256]]);
  for (const digest of inventory.engines) {
    if (typeof digest !== "string" || !sha256Pattern.test(digest)) throw Error(invalid);
    const file = engineFile(digest);
    if (engines.has(file)) throw Error(invalid);
    const path = join(output, file);
    const binary = lstatSync(path, { throwIfNoEntry: false });
    if (!binary) throw Error(`Missing retained decompiler engine: ${file}`);
    if (!binary.isFile() || sha256Of(readFileSync(path)) !== digest)
      throw Error(`Retained decompiler engine digest mismatch: ${file}`);
    engines.set(file, digest);
  }
  for (const file of readdirSync(output)) {
    if (file.startsWith("engine-") && file.endsWith(".wasm") && !engines.has(file))
      throw Error(`Unlisted decompiler engine: ${file}`);
  }
  return engines;
}

function publish(manifest, bytes, notices) {
  const output = fileURLToPath(dir);
  const lock = join(output, ".publish-lock");
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === "EEXIST") throw Error("Another decompiler release is publishing.");
    throw error;
  }
  let staging;
  let retainRecovery = false;
  try {
    // Resolve the last published release while holding the writer lock. The
    // preceding engine must still match its public URL when it becomes retained.
    const active = readManifest();
    const activePath = join(output, active.file);
    const current = lstatSync(activePath, { throwIfNoEntry: false });
    if (!current?.isFile() || current.size !== active.bytes || sha256Of(readFileSync(activePath)) !== active.sha256)
      throw Error(`Previous decompiler engine does not match its manifest: ${active.file}`);
    const engines = verifyRetainedEngines(output, active);
    const existingDigest = engines.get(manifest.file);
    if (existingDigest && existingDigest !== manifest.sha256)
      throw Error(`Decompiler engine filename collision: ${manifest.file}`);
    engines.delete(manifest.file);
    const inventory = { formatVersion: 1, engines: [...engines.values()].sort() };
    const files = [
      ...(existingDigest ? [] : [[manifest.file, bytes]]),
      ["LICENSE.txt", sourceLicense],
      ["THIRD-PARTY-NOTICES.txt", notices],
      [inventoryFile, JSON.stringify(inventory, null, 2) + "\n"],
      ["manifest.json", JSON.stringify(manifest) + "\n"],
    ];
    // Stage the replacement files and backups beside the current release.
    staging = mkdtempSync(join(output, ".publish-"));
    const previous = join(staging, "previous");
    mkdirSync(previous);
    const prepared = files.map(([file, contents]) => {
      const source = join(staging, file);
      const target = join(output, file);
      const existing = lstatSync(target, { throwIfNoEntry: false });
      if (existing && !existing.isFile()) throw Error(`Invalid decompiler release file: ${target}`);
      const backup = existing ? join(previous, file) : undefined;
      if (backup) copyFileSync(target, backup);
      writeFileSync(source, contents);
      return { source, target, backup };
    });
    const applied = [];
    try {
      for (const file of prepared) {
        renameSync(file.source, file.target);
        applied.push(file);
      }
    } catch (error) {
      try {
        for (const { target, backup } of applied.reverse()) {
          if (backup) renameSync(backup, target);
          else unlinkSync(target);
        }
      } catch (rollback) {
        retainRecovery = true;
        throw new AggregateError([error, rollback], `Decompiler release rollback failed. Recovery files are in ${staging}.`);
      }
      throw error;
    }
  } finally {
    try {
      if (staging && !retainRecovery) rmSync(staging, { recursive: true, force: true });
    } finally {
      rmdirSync(lock);
    }
  }
}

let manifest;
if (!checkOnly) {
  const { cargoWasmPath, readCargoMessages } = await import("./cargo-artifact.mjs");
  const manifestPath = join(realpathSync(engineRoot), "Cargo.toml");
  const sourceSha256 = sourceDigest();
  const metadata = spawnSync(
    "cargo",
    ["metadata", "--locked", "--format-version", "1"],
    { cwd: engineRoot, encoding: "utf8" },
  );
  if (metadata.status !== 0)
    throw Error("Could not collect dependency license notices.");
  const { packages } = JSON.parse(metadata.stdout);
  if (!Array.isArray(packages))
    throw Error("Invalid Cargo metadata for the decompiler build.");
  const build = spawnSync(
    "cargo",
    [
      "build",
      "--locked",
      "--release",
      "--lib",
      "--target",
      "wasm32-unknown-unknown",
      "--manifest-path",
      manifestPath,
      "--message-format=json-render-diagnostics",
    ],
    {
      cwd: engineRoot,
      encoding: "utf8",
      stdio: ["inherit", "pipe", "inherit"],
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  const messages = readCargoMessages(build.stdout, console.log);
  if (build.error) throw build.error;
  if (build.status !== 0) process.exit(build.status ?? 1);
  const bytes = readFileSync(cargoWasmPath(messages, { manifestPath, name: "soroban_auditor" }));
  const sha256 = sha256Of(bytes);
  const file = engineFile(sha256);
  manifest = {
    version: "2.5.1-sc.22",
    lowering: "wasm2rs 0.2.0 + Stellar ABI adapter + strict SDK recovery",
    upstream: "5c2aff47e83d4fbba3242a7a368c0bfd779b30a8",
    file,
    sha256,
    bytes: bytes.length,
    sourceSha256,
  };
  const notices = [];
  for (const pkg of packages) {
    const folder = dirname(pkg.manifest_path);
    notices.push(
      "\n" +
        pkg.name +
        " " +
        pkg.version +
        " · " +
        (pkg.license ?? "See package source") +
        "\n" +
        (pkg.repository ?? "") +
        "\n",
    );
    const names = new Set(
      readdirSync(folder).filter((name) =>
        /^(licen[cs]e|copying|notice)([._-].*)?$/i.test(name),
      ),
    );
    if (pkg.license_file) names.add(pkg.license_file);
    for (const name of names) {
      try {
        notices.push(readFileSync(join(folder, name), "utf8"));
      } catch {
        /* A license path may be a directory; the package repository remains listed. */
      }
    }
  }
  // Serialize the notice bundle with the same LF endings as the tracked release.
  const thirdParty = notices.join("\n").replaceAll("\r\n", "\n");
  manifest.thirdPartyNoticesSha256 = sha256Of(thirdParty);
  verifyNotices(sourceLicense, thirdParty, manifest);
  verifyEngine(manifest, bytes);
  publish(manifest, bytes, thirdParty);
} else {
  manifest = readManifest();
  verifyEngine(manifest, readFileSync(new URL(manifest.file, dir)));
  verifyNotices(
    readFileSync(new URL("LICENSE.txt", dir)),
    readFileSync(new URL("THIRD-PARTY-NOTICES.txt", dir)),
    manifest,
  );
  verifyRetainedEngines(fileURLToPath(dir), manifest);
}
console.log(
  "Decompiler " +
    manifest.version +
    ": checked " +
    manifest.bytes +
    " bytes (" +
    manifest.sha256.slice(0, 16) +
    ")",
);
