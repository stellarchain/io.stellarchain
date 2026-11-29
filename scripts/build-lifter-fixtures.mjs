import { readFile, writeFile, lstat, mkdir, mkdtemp, copyFile, realpath, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cargoWasmPath, readCargoMessages } from "./cargo-artifact.mjs";
import { fixtureDigest } from "./decompiler-fixture-manifest.mjs";
import { buildEnvironment } from "./lifter-build-options.mjs";
import { publishLifterFixtures, withLifterFixtureLocks } from "./sdk-roundtrip-output.mjs";
const execute = promisify(execFile),
  repository = fileURLToPath(new URL("../", import.meta.url));
const root = resolve(
  process.argv[2] ?? "docs/decompilation-roundtrip/faithful/fixtures",
);
const cacheOption = process.argv.indexOf("--cache-from", 3);
if (cacheOption !== -1 && !process.argv[cacheOption + 1]) throw Error("--cache-from requires a directory.");
const cache = cacheOption === -1 ? root : resolve(process.argv[cacheOption + 1]);
const target = join(cache, "build-target");
const fixtures = [
  ["conformance-fixtures", "host-memory", "host_memory_fixture", []],
  ["conformance-fixtures", "no-memory", "no_memory_fixture", ["--no-memory"]],
  [
    "conformance-fixtures",
    "hidden-memory",
    "hidden_memory_fixture",
    ["--hidden-memory"],
  ],
  ["core-fixtures", "core-ops", "core_ops_fixture", []],
  ["reserved-export", "reserved-export", "reserved_export_fixture", []],
];

async function buildFixture(staging, [example, folder, name, extra]) {
  const dir = join(staging, folder);
  await mkdir(dir, { recursive: true });
  const generated = await execute(
    "cargo",
    [
      "run",
      "--locked",
      "--manifest-path",
      join(repository, "tools/stellar-wasm-lifter/Cargo.toml"),
      "--example",
      example,
      "--",
      dir,
      ...extra,
    ],
    { timeout: 180000, maxBuffer: 16 * 1024 * 1024 },
  );
  // Carry forward the previous resolution while keeping the shared target cache.
  const lockfile = join(cache, folder, "Cargo.lock");
  try {
    if (!(await lstat(lockfile)).isFile()) throw Error(`Invalid lifter fixture lockfile: ${lockfile}`);
    await copyFile(lockfile, join(dir, "Cargo.lock"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const manifestPath = await realpath(join(dir, "Cargo.toml"));
  const input = join(dir, "original.wasm");
  const source = join(dir, "src/lib.rs");
  const originalBytes = await readFile(input);
  const sourceBytes = await readFile(source);
  const built = await execute(
    "cargo",
    [
      "build",
      "--release",
      "--target",
      "wasm32v1-none",
      "--message-format=json-render-diagnostics",
      "--manifest-path",
      manifestPath,
    ],
    {
      env: buildEnvironment(
        sourceBytes.toString("utf8"),
        target,
      ),
      timeout: 180000,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  const output = [];
  const messages = readCargoMessages(built.stdout, line => output.push(line + "\n"));
  await writeFile(
    join(dir, "build.log"),
    generated.stdout + generated.stderr + output.join("") + built.stderr,
  );
  const rebuilt = await readFile(cargoWasmPath(messages, { manifestPath, name }));
  if (!WebAssembly.validate(rebuilt))
    throw new Error(folder + " rebuilt to invalid WebAssembly");
  const artifact = join(dir, name + ".wasm");
  await writeFile(artifact, rebuilt);
  const record = {
    folder,
    inputSha256: fixtureDigest(originalBytes),
    sourceSha256: fixtureDigest(sourceBytes),
    rebuiltSha256: fixtureDigest(rebuilt),
  };
  return { record, evidence: [[input, record.inputSha256], [source, record.sourceSha256], [artifact, record.rebuiltSha256]] };
}

await mkdir(root, { recursive: true });
await mkdir(cache, { recursive: true });
await withLifterFixtureLocks(await realpath(cache), await realpath(root), async () => {
  const staging = await mkdtemp(join(root, ".lifter-fixtures-"));
  let keepRecovery = false;
  try {
    const builds = [];
    for (const fixture of fixtures) builds.push(await buildFixture(staging, fixture));
    const receiptPath = join(staging, "build-results.json");
    const receipt = Buffer.from(JSON.stringify({
      checkedAt: new Date().toISOString(),
      fixtures: builds.map(({ record }) => record),
    }, null, 2) + "\n");
    await writeFile(receiptPath, receipt, { flag: "wx" });
    const core = await execute(
      process.execPath,
      [join(repository, "scripts/verify-lifter-core.mjs"), join(staging, "core-ops")],
      { timeout: 60000 },
    );
    for (const { evidence } of builds) {
      for (const [path, digest] of evidence) {
        if (fixtureDigest(await readFile(path)) !== digest) throw Error(`Lifter fixture changed during verification: ${path}`);
      }
    }
    const entry = await lstat(receiptPath);
    if (!entry.isFile() || entry.nlink !== 1 || !(await readFile(receiptPath)).equals(receipt))
      throw Error(`Lifter fixture receipt changed during verification: ${receiptPath}`);
    publishLifterFixtures(staging, root);
    console.log(core.stdout);
  } catch (error) {
    keepRecovery = error.recoveryDirectory === staging;
    throw error;
  } finally {
    if (!keepRecovery) await rm(staging, { recursive: true, force: true });
  }
});
