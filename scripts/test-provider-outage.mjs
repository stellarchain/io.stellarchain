import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 24 || (major === 24 && minor < 5))
  throw new Error("The outage check requires Node 24.5 or newer for HTTP proxy support.");
if (process.env.PLAYWRIGHT_LIVE_ORION === "1")
  throw new Error("Run live Orion checks separately from the outage check.");

const port = Number(process.env.PLAYWRIGHT_OUTAGE_PORT ?? "3042");
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("PLAYWRIGHT_OUTAGE_PORT must be a port from 1024 to 65535.");
const args = process.argv.slice(2);
if (args.some(arg => /^(?:-c|--config(?:=|$))/.test(arg)))
  throw new Error("The outage check uses playwright.outage.config.ts.");

const denied = new Map();
function record(target, fallback) {
  let host;
  try { host = new URL(target, fallback).hostname; }
  catch { host = "invalid-target"; }
  denied.set(host, (denied.get(host) ?? 0) + 1);
}

// The proxy has no forwarding path or upstream credentials.
const proxy = createServer((request, response) => {
  record(request.url, "http://invalid-target");
  response.writeHead(503, { "access-control-allow-origin": "*", connection: "close" });
  response.end("Provider unavailable in outage test");
});
const sockets = new Set();
proxy.on("connection", socket => {
  sockets.add(socket);
  socket.once("close", () => sockets.delete(socket));
});
proxy.on("connect", (request, socket) => {
  record("https://" + request.url);
  // HTTP has handed off this socket. Browsers can reset a denied tunnel.
  socket.on("error", () => socket.destroy());
  socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
});

try {
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  const proxyUrl = `http://127.0.0.1:${proxy.address().port}`;
  const localOnly = "localhost,127.0.0.1";
  const run = spawn(process.execPath, [
    require.resolve("@playwright/test/cli"), "test", "--config=playwright.outage.config.ts", ...args,
  ], {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_USE_ENV_PROXY: "1",
      HTTP_PROXY: proxyUrl, http_proxy: proxyUrl,
      HTTPS_PROXY: proxyUrl, https_proxy: proxyUrl,
      ALL_PROXY: proxyUrl, all_proxy: proxyUrl,
      NO_PROXY: localOnly, no_proxy: localOnly,
      PLAYWRIGHT_OUTAGE_PROXY: proxyUrl,
      PLAYWRIGHT_BASE_URL: `http://127.0.0.1:${port}`,
    },
  });
  // Playwright tears down its owned web server when it handles SIGINT.
  const stop = () => run.kill("SIGINT");
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const [code] = await once(run, "exit");
    process.exitCode = code ?? 1;
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
} finally {
  proxy.close();
  for (const socket of sockets) socket.destroy();
  console.error("Denied outbound requests by hostname", Object.fromEntries([...denied].sort()));
}
