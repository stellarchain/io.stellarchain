import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the generated token check rejects drift and leaves the stylesheet untouched", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "stellarchain-token-check-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const output = join(directory, "src/registry/antuikit/styles/antuikit.tokens.generated.css");
  mkdirSync(dirname(output), { recursive: true });
  const committedCss = readFileSync(new URL("../src/registry/antuikit/styles/antuikit.tokens.generated.css", import.meta.url));
  const drifted = Buffer.concat([committedCss, Buffer.from("\n/* deliberate drift */\n")]);
  writeFileSync(output, drifted);

  const result = spawnSync(process.execPath, [
    fileURLToPath(import.meta.resolve("tsx/cli")),
    "--tsconfig", fileURLToPath(new URL("../tsconfig.json", import.meta.url)),
    fileURLToPath(new URL("../scripts/build-antuikit-tokens.tsx", import.meta.url)),
    "--check",
  ], { cwd: directory, encoding: "utf8", timeout: 30000 });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /is missing or out of date/);
  assert.deepEqual(readFileSync(output), drifted);
});
