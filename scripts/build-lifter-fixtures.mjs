import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { buildEnvironment } from "./lifter-build-options.mjs";
const execute = promisify(execFile),
  repository = fileURLToPath(new URL("../", import.meta.url));
const root = resolve(
  process.argv[2] ?? "docs/decompilation-roundtrip/faithful/fixtures",
);
const target = join(root, "build-target");
const report = [];
for (const [example, folder, name, extra] of [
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
]) {
  const dir = join(root, folder);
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
  const built = await execute(
    "cargo",
    [
      "build",
      "--release",
      "--target",
      "wasm32v1-none",
      "--manifest-path",
      join(dir, "Cargo.toml"),
    ],
    {
      env: buildEnvironment(
        await readFile(join(dir, "src/lib.rs"), "utf8"),
        target,
      ),
      timeout: 180000,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  await writeFile(
    join(dir, "build.log"),
    generated.stdout + generated.stderr + built.stdout + built.stderr,
  );
  await copyFile(
    join(target, "wasm32v1-none/release", name + ".wasm"),
    join(dir, name + ".wasm"),
  );
  if (!WebAssembly.validate(await readFile(join(dir, name + ".wasm"))))
    throw new Error(folder + " rebuilt to invalid WebAssembly");
  const sha = (data) => createHash("sha256").update(data).digest("hex");
  report.push({
    folder,
    inputSha256: sha(await readFile(join(dir, "original.wasm"))),
    sourceSha256: sha(await readFile(join(dir, "src/lib.rs"))),
    rebuiltSha256: sha(await readFile(join(dir, name + ".wasm"))),
  });
}
const core = await execute(
  process.execPath,
  [join(repository, "scripts/verify-lifter-core.mjs"), join(root, "core-ops")],
  { timeout: 60000 },
);
console.log(core.stdout);
await writeFile(
  join(root, "build-results.json"),
  JSON.stringify(
    { checkedAt: new Date().toISOString(), fixtures: report },
    null,
    2,
  ) + "\n",
);
