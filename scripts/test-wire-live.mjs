#!/usr/bin/env node
// Checks the app's parsers against what Orion sends right now.
// Read-only: it sends the GET requests of scripts/record-wire-fixtures.mjs and nothing else,
// keeps every response whole and runs tests/wire-contract.test.ts on them.
//
// Exit status:
//   0   every family was read and is decoded as the app expects
//   1   a family is no longer decoded as the app expects: the provider's shape changed, or a parser did
//   75  the provider could not be read (unreachable, rate limited or failing), so the families
//       named were not checked; the ones that were read still decode
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DRIFT = 1, UNAVAILABLE = 75;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = mkdtempSync(join(tmpdir(), "stellarchain-wire-"));
const run = (args, env = {}) =>
  spawnSync(process.execPath, args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } }).status ?? 1;
/** A line the workflow run shows on its summary page. */
const annotate = (title, message) => {
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=${title}::${message}`);
};

try {
  const recorded = run(["scripts/record-wire-fixtures.mjs", "--whole", "--out", out]);
  const indexPath = join(out, "index.json");
  if ((recorded !== 0 && recorded !== UNAVAILABLE) || !existsSync(indexPath)) {
    console.error("\nThe recorder did not finish; nothing was checked.");
    process.exitCode = DRIFT;
  } else {
    const tap = join(out, "result.tap");
    run([
      "node_modules/tsx/dist/cli.mjs", "--test",
      "--test-reporter=spec", "--test-reporter-destination=stdout",
      "--test-reporter=tap", `--test-reporter-destination=${tap}`,
      "tests/wire-contract.test.ts",
    ], { WIRE_FIXTURES: out });
    const result = existsSync(tap) ? readFileSync(tap, "utf8") : "";
    const passed = [...result.matchAll(/^ok \d+ - /gm)].length;
    // A sample's test ends with its name in brackets; any other failure is reported by its title.
    const drifted = [...result.matchAll(/^not ok \d+ - (.+)$/gm)].map(([, title]) => /\(([\w-]+)\)$/.exec(title)?.[1] ?? title);
    const { missing } = JSON.parse(readFileSync(indexPath, "utf8"));
    const unread = missing.filter(sample => sample.unavailable);
    const absent = missing.filter(sample => !sample.unavailable);

    console.log(`\nOrion wire check: ${passed} checks passed.`);
    if (absent.length) console.log(`Not at hand, so not checked: ${absent.map(sample => `${sample.name} (${sample.reason})`).join(", ")}.`);
    if (unread.length) {
      const names = unread.map(sample => `${sample.name} (${sample.reason})`).join(", ");
      console.error(`Could not be read, so not checked: ${names}.`);
      annotate("Orion could not be read", names);
    }
    if (drifted.length || !passed) {
      const names = drifted.join(", ") || "no check ran";
      console.error(`No longer decoded as the app expects: ${names}.`);
      annotate("Orion wire shape changed", names);
    }
    process.exitCode = drifted.length || !passed ? DRIFT : unread.length ? UNAVAILABLE : 0;
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
