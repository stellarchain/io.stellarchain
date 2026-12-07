import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import nextConfig from "../next.config";
import { ANALYTICS_HOST, contentSecurityPolicy, securityHeaders } from "../src/lib/security-headers";

const directives = (policy: string) =>
  new Map(policy.split("; ").map(part => {
    const [name, ...sources] = part.split(" ");
    return [name, sources] as const;
  }));
const header = (name: string, options?: { development?: boolean }) =>
  securityHeaders(options).find(entry => entry.key === name)?.value;

test("the page cannot be framed, rebased, or made to post or embed elsewhere", () => {
  const policy = directives(contentSecurityPolicy());
  assert.deepEqual(policy.get("frame-ancestors"), ["'none'"]);
  assert.deepEqual(policy.get("frame-src"), ["'none'"]);
  assert.deepEqual(policy.get("object-src"), ["'none'"]);
  assert.deepEqual(policy.get("base-uri"), ["'self'"]);
  assert.deepEqual(policy.get("form-action"), ["'self'"]);
  assert.equal(header("X-Frame-Options"), "DENY");
});

test("scripts and connections reach the app's own origin and the one analytics host, nothing else", () => {
  const policy = directives(contentSecurityPolicy());
  assert.deepEqual(policy.get("default-src"), ["'self'"]);
  assert.deepEqual(policy.get("connect-src"), ["'self'", ANALYTICS_HOST]);
  assert.deepEqual(policy.get("worker-src"), ["'self'"]);
  const scripts = policy.get("script-src") ?? [];
  assert.deepEqual(scripts.filter(source => !source.startsWith("'")), [ANALYTICS_HOST]);
  assert.ok(scripts.includes("'self'"));
  // The contract inspector and the decompiler compile WebAssembly; nothing evaluates strings.
  assert.ok(scripts.includes("'wasm-unsafe-eval'"));
  assert.ok(!scripts.includes("'unsafe-eval'"));
  for (const sources of policy.values()) assert.ok(!sources.includes("*") && !sources.includes("http:"));
});

test("images come from the app's own origin or the page itself, never from another host", async () => {
  const policy = directives(contentSecurityPolicy());
  assert.deepEqual(policy.get("img-src"), ["'self'", "data:", "blob:"]);
  assert.deepEqual(directives(contentSecurityPolicy({ development: true })).get("img-src"), policy.get("img-src"));
  // No directive admits a whole scheme of hosts, which is what `https:` would be.
  for (const [name, sources] of policy) assert.ok(!sources.includes("https:"), name);
  // The image optimizer fetches on the server: it is given no remote host either.
  assert.deepEqual(nextConfig.images?.remotePatterns ?? [], []);
  assert.deepEqual(nextConfig.images?.domains ?? [], []);
});

test("only the development server may evaluate strings, which React's error overlay needs", () => {
  const development = directives(contentSecurityPolicy({ development: true })).get("script-src") ?? [];
  assert.ok(development.includes("'unsafe-eval'"));
  const production = contentSecurityPolicy().replace(" 'unsafe-eval'", "");
  assert.equal(contentSecurityPolicy({ development: true }).replace(" 'unsafe-eval'", ""), production);
});

test("transport, sniffing, referrer, opener and device access are pinned on every response", () => {
  const maxAge = Number(header("Strict-Transport-Security")?.match(/^max-age=(\d+)$/)?.[1]);
  assert.ok(maxAge >= 31_536_000, "HSTS lasts at least a year and binds this host only");
  assert.equal(header("X-Content-Type-Options"), "nosniff");
  assert.equal(header("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(header("Cross-Origin-Opener-Policy"), "same-origin");
  assert.match(header("Permissions-Policy") ?? "", /camera=\(\).*microphone=\(\).*geolocation=\(\).*payment=\(\)/);
});

test("the server applies the policy to every path", async () => {
  const rules = await nextConfig.headers!();
  assert.equal(rules.length, 1);
  assert.equal(rules[0].source, "/(.*)");
  assert.deepEqual(rules[0].headers, securityHeaders({ development: process.env.NODE_ENV === "development" }));
});

test("static files served without the Worker carry the same production policy", () => {
  const file = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  const start = file.split("\n").indexOf("/*");
  assert.notEqual(start, -1, "public/_headers has a rule for every path");
  const block: string[] = [];
  for (const line of file.split("\n").slice(start + 1)) {
    if (!line.startsWith("  ")) break;
    block.push(line.trim());
  }
  assert.deepEqual(block, securityHeaders().map(({ key, value }) => `${key}: ${value}`));
});
