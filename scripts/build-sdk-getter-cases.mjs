// Data-only, reviewed production getter cases. Never execute contract-provided
// source here. Unsupported source shapes fail the coverage gate below.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
if (!process.argv[2]) throw Error("Usage: node scripts/build-sdk-getter-cases.mjs EVIDENCE_ROOT");
const root = resolve(process.argv[2]);
const comparison = JSON.parse(readFileSync(join(root, "comparison.json")));
const changed = comparison?.changedSdkBinaries;
if (!Array.isArray(changed) || !changed.length ||
    changed.some(hash => typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) ||
    new Set(changed).size !== changed.length)
  throw Error("Changed SDK binaries must contain distinct full SHA-256 hashes");

const reviewedAuthorizationProgram = "b8ad4504c11e7c763c663b6b27f70b4558b53f688307d634f1aaf4e9b61e3c49";
const cases = [];
for (const hash of changed) {
  const source = readFileSync(join(root, "top100/programs", hash, "sdk/src/lib.rs"), "utf8");
  for (const body of source.split(/(?=^    pub fn )/m).slice(1)) {
    const signature = /^    pub fn (\w+)\(env: Env\) -> [^{]+\{/.exec(body);
    if (!signature || !body.includes(".instance()")) continue;
    const read = /get::<_, (Address|Bytes)>\(\s*&([a-zA-Z_]\w*)\s*\)/.exec(body);
    const direct = /get::<_, (Address|Bytes)>\(\s*&symbol_short!\("(\w+)"\)\s*\)/.exec(body);
    if (!read && !direct) continue;
    const literals = [...body.matchAll(/symbol_short!\("(\w+)"\)|Symbol::new\(\s*&env,\s*"(\w+)"\s*\)/g)].map(m => m[1] ?? m[2]);
    const names = [...new Set(literals)];
    if (names.length !== 1) continue;
    let shape = "symbol";
    if (read) {
      const declaration = new RegExp("let " + read[2] + "([\\s\\S]*?);").exec(body)?.[1];
      if (!declaration) continue;
      if (/^\s*:\s*Symbol\s*=/.test(declaration)) shape = "symbol";
      else if (declaration.includes("Vec::from_array") || /^\s*=\s*\(/.test(declaration)) shape = "tuple";
      else continue;
    }
    cases.push({ hash, method: signature[1], key: names[0], shape, type: (read ?? direct)[1], arguments: [], requiresAuth: body.includes(".require_auth(") });
  }
  if (hash === reviewedAuthorizationProgram) {
    for (const method of ["set_exec", "set_blend"]) cases.push({ hash, method, key: "Admin", shape: "symbol", type: "Void", arguments: ["stored-address", "next-address"], requiresAuth: true });
  }
}
const covered = new Set(cases.map(c => c.hash));
if (covered.size !== changed.length) throw Error("A changed SDK binary lacks an executable getter/authorization case");
writeFileSync(join(root, "getter-cases.json"), JSON.stringify({ scope: "Selected recovered methods, seeded instance state, no constructor assumptions; not whole-program equivalence.", cases }, null, 2) + "\n");
console.log(`${cases.length} method cases across ${covered.size} changed SDK programs`);
