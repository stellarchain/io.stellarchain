import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function fixture(context) {
  const root = mkdtempSync(join(tmpdir(), "stellarchain-cloudflare-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const adapter = join(root, "node_modules", "@opennextjs", "cloudflare");
  mkdirSync(adapter, { recursive: true });
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "src", "lib"), { recursive: true });
  for (const file of ["scripts/cloudflare.mjs", "src/lib/orion-origin.mjs"]) {
    cpSync(new URL(`../${file}`, import.meta.url), join(root, file));
  }
  writeFileSync(join(adapter, "package.json"), JSON.stringify({
    bin: { "opennextjs-cloudflare": "cli.cjs" },
  }));
  writeFileSync(join(adapter, "cli.cjs"), `
    const [command, ...target] = process.argv.slice(2);
    console.log(JSON.stringify([command, target, process.env.NEXT_PUBLIC_EXPLORER_NETWORK, process.env.SKIP_NEXT_APP_BUILD, process.env.CLOUDFLARE_ENV ?? null, process.env.STELLARCHAIN_CLOUDFLARE_BUILD]));
    if (command === "build" && process.env.FIXTURE_BUILD_FAIL === "yes") process.exitCode = 7;
  `);

  const run = (action, env = {}) => spawnSync(process.execPath, ["scripts/cloudflare.mjs", action], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      NEXT_PUBLIC_EXPLORER_NETWORK: "",
      NEXT_PUBLIC_EXPLORER_MAINNET_URL: "https://mainnet-explorer.example",
      NEXT_PUBLIC_EXPLORER_TESTNET_URL: "https://testnet-explorer.example",
      NEXT_PUBLIC_EXPLORER_FUTURENET_URL: "https://futurenet-explorer.example",
      SITE_URL: "",
      SKIP_NEXT_APP_BUILD: "yes",
      CLOUDFLARE_ENV: "futurenet",
      FIXTURE_BUILD_FAIL: "",
      ...env,
    },
  });
  return { root, run };
}

const calls = result => result.stdout.trim().split("\n").filter(Boolean).map(line => JSON.parse(line));

test("Cloudflare deploy and preview build the same network they serve", context => {
  const { run } = fixture(context);
  for (const network of ["mainnet", "testnet", "futurenet"]) {
    const target = network === "mainnet" ? [] : ["--env", network];
    for (const action of ["deploy", "preview"]) {
      const result = run(action, { NEXT_PUBLIC_EXPLORER_NETWORK: network });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(calls(result), [["build", target, network, "no", null, "1"], [action, target, network, "no", null, "1"]]);
    }
  }
});

test("Cloudflare deploy stops when the build fails or the selected public origin is invalid", context => {
  const { run } = fixture(context);
  const failed = run("deploy", { FIXTURE_BUILD_FAIL: "yes" });
  assert.equal(failed.status, 7);
  assert.deepEqual(calls(failed), [["build", [], "mainnet", "no", null, "1"]]);

  const upstream = run("deploy", { NEXT_PUBLIC_EXPLORER_MAINNET_URL: "https://pubnet.stellarchain.io" });
  assert.notEqual(upstream.status, 0);
  assert.match(upstream.stderr, /dedicated HTTPS Explorer origin/);
  assert.deepEqual(calls(upstream), []);

  const mismatch = run("deploy", { SITE_URL: "https://another-site.example" });
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /SITE_URL must match/);
  assert.deepEqual(calls(mismatch), []);
});

test("Cloudflare build rejects dotenv files without displaying their contents", context => {
  const { root, run } = fixture(context);
  writeFileSync(join(root, ".env.test.local"), "FIXTURE_TOKEN=must-never-be-displayed\n");
  const result = run("build");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /\.env\.test\.local/);
  assert.doesNotMatch(result.stderr, /must-never-be-displayed/);
  assert.deepEqual(calls(result), []);
});
