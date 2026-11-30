import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { EXPLORER_NETWORK, EXPLORER_NETWORKS, EXPLORER_SITES } from "../src/lib/orion-origin.mjs";

const project = new URL("../", import.meta.url);
const dotenvFiles = [
  ".env",
  ".env.local",
  ...["development", "production", "test"].flatMap(
    mode => [`.env.${mode}`, `.env.${mode}.local`],
  ),
];

function main() {
  const [action, ...extra] = process.argv.slice(2);
  if (!["build", "preview", "deploy"].includes(action) || extra.length) {
    throw new Error("Run an npm Cloudflare script with NEXT_PUBLIC_EXPLORER_NETWORK set for the target network.");
  }

  // OpenNext serializes these files into the Worker, including non-production values.
  const found = dotenvFiles.filter(file => existsSync(new URL(file, project)));
  if (found.length) {
    throw new Error(`OpenNext bundles these dotenv files into the Worker: ${found.join(", ")}. Build from a clean checkout and pass public build settings through the shell.`);
  }

  const network = EXPLORER_NETWORK.id;
  if (action === "deploy") {
    const origin = EXPLORER_SITES[network];
    if (!origin?.startsWith("https://") ||
        Object.values(EXPLORER_NETWORKS).some(provider => provider.origin === origin)) {
      throw new Error(`Configure a dedicated HTTPS Explorer origin for ${network} before deploying.`);
    }
    if (process.env.SITE_URL && new URL(process.env.SITE_URL).origin !== origin) {
      throw new Error("SITE_URL must match the selected Explorer origin.");
    }
  }

  const require = createRequire(import.meta.url);
  const packagePath = require.resolve("@opennextjs/cloudflare/package.json");
  const { bin } = JSON.parse(readFileSync(packagePath, "utf8"));
  const cli = resolve(dirname(packagePath), bin["opennextjs-cloudflare"]);
  const target = network === "mainnet" ? [] : ["--env", network];
  const env = {
    ...process.env,
    NEXT_PUBLIC_EXPLORER_NETWORK: network,
    SKIP_NEXT_APP_BUILD: "no",
    STELLARCHAIN_CLOUDFLARE_BUILD: "1",
  };
  // Wrangler otherwise uses an inherited CLOUDFLARE_ENV for the default profile.
  delete env.CLOUDFLARE_ENV;

  const run = command => {
    const result = spawnSync(process.execPath, [cli, command, ...target], {
      cwd: project, env, stdio: "inherit",
    });
    if (result.error) throw result.error;
    return result.status ?? 1;
  };

  const status = run("build");
  return status || (action === "build" ? 0 : run(action));
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
