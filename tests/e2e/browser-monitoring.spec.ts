import { request as requestHttp } from "node:http";
import { gunzipSync } from "node:zlib";
import { expect, test, type Page, type Route } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const mainnetOrigin = "https://stellarchain.io";
const sandboxOrigin = "https://testnet.stellarchain.io";
const errorPath = "/api/telemetry/browser";
const privateQuery = "private-query-value-for-monitoring-test";
const privateFragment = "private-fragment-for-monitoring-test";
const privateBody = "private-upstream-body-for-monitoring-test";
const ray = "a65689d11f526316-LHR";

type Report = { name: string; page: string; kind?: string; state?: string };

test.skip(!process.env.PLAYWRIGHT_OUTAGE_PROXY ||
  (process.env.NEXT_PUBLIC_EXPLORER_NETWORK ?? "mainnet") !== "mainnet" ||
  (process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_EXPLORER_MAINNET_URL?.trim()) !== mainnetOrigin,
  "Run the provider-outage suite against a Mainnet production build configured for https://stellarchain.io.");

async function serveFromLoopback(route: Route, loopback: URL, recordJavaScriptBytes: (bytes: number) => void) {
  const request = route.request();
  const source = new URL(request.url());
  const target = new URL(loopback.origin);
  target.pathname = source.pathname;
  target.search = source.search;
  const sentHeaders = await request.allHeaders();
  delete sentHeaders.host;
  sentHeaders["accept-encoding"] = "gzip";
  // Measure the bytes negotiated with the production server. Playwright's
  // synthetic responses require a decoded body before delivery to Chromium.
  const response = await new Promise<Parameters<Route["fulfill"]>[0]>((resolve, reject) => {
    const pull = requestHttp(target, { method: request.method(), headers: sentHeaders }, incoming => {
      const chunks: Buffer[] = [];
      incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
      incoming.on("error", reject);
      incoming.on("end", () => {
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(incoming.headers)) {
          if (!["transfer-encoding", "connection", "content-encoding", "content-length"].includes(name) && typeof value === "string") {
            headers[name] = value;
          }
        }
        const encoded = Buffer.concat(chunks);
        if (source.pathname.startsWith("/_next/") && source.pathname.endsWith(".js")) recordJavaScriptBytes(encoded.length);
        try {
          const body = encoded.length && incoming.headers["content-encoding"] === "gzip" ? gunzipSync(encoded) : encoded;
          resolve({ status: incoming.statusCode, headers, body });
        } catch (error) { reject(error); }
      });
    });
    pull.on("error", reject);
    pull.setTimeout(15_000, () => pull.destroy(Error("The loopback production server did not respond.")));
    pull.end();
  });
  await route.fulfill(response);
}

async function observe(page: Page, baseURL: string | undefined) {
  const loopback = new URL(baseURL ?? "http://localhost:3000");
  if (loopback.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(loopback.hostname)) {
    throw Error("Use a loopback production build for the browser monitoring tests.");
  }
  const batches: { reports: Report[] }[] = [];
  const destinations: string[] = [];
  let scriptBytes = 0;
  let faroRequests = 0;
  const context = page.context();
  // Block unmocked external traffic, including analytics and upstream traffic.
  await context.route(() => true, route => route.abort());
  await context.route(url => url.origin === loopback.origin, route => route.continue());
  await context.route(url => url.origin === mainnetOrigin || url.origin === sandboxOrigin, route =>
    serveFromLoopback(route, loopback, bytes => { scriptBytes += bytes; }));
  await context.route(url => url.pathname === errorPath, async route => {
    const request = route.request();
    const body = request.postDataBuffer();
    expect(request.method()).toBe("POST");
    const headers = await request.allHeaders();
    expect(headers["content-type"]).toMatch(/^application\/json/);
    expect(headers.origin).toBe(mainnetOrigin);
    expect(headers).not.toHaveProperty("referer");
    if (!body) throw Error("The browser error route received an empty body.");
    expect(body.length).toBeLessThanOrEqual(8 * 1024);
    const batch = JSON.parse(body.toString("utf8"));
    expect(Object.keys(batch)).toEqual(["reports"]);
    expect(batch.reports.length).toBeGreaterThan(0);
    expect(batch.reports.length).toBeLessThanOrEqual(16);
    batches.push(batch);
    destinations.push(new URL(request.url()).origin);
    await route.fulfill({ status: 204 });
  });
  await context.route(url => url.hostname.startsWith("faro-collector-"), route => {
    faroRequests++;
    return route.abort();
  });
  await installScopedRowFixtures(page);
  return { batches, loopback, destinations, scriptBytes: () => scriptBytes, faroRequests: () => faroRequests,
    reports: () => batches.flatMap(batch => batch.reports) };
}

async function installHealthyLiveWorker(page: Page) {
  // A ready port avoids the known polling fallback in the isolated row fixtures.
  // Protect the getter so fixture init scripts can run in either order.
  await page.addInitScript(() => {
    class ReadyWorker {
      port = {
        onmessage: undefined as ((event: MessageEvent) => void) | undefined,
        start: () => queueMicrotask(() => this.port.onmessage?.(new MessageEvent("message", { data: { type: "ready" } }))),
        close: () => {},
        postMessage: () => {},
      };
    }
    Object.defineProperty(window, "SharedWorker", { configurable: true, get: () => ReadyWorker, set: () => {} });
  });
}

async function reportScriptError(page: Page) {
  await page.evaluate(message => window.dispatchEvent(new ErrorEvent("error", {
    message, filename: `${location.origin}/_next/static/chunks/test.js?data=${message}`, lineno: 42, colno: 8,
  })), privateBody);
}

test("healthy Mainnet views stay silent and retain the initial ledger bundle budget", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await installHealthyLiveWorker(page);
  await page.clock.install();
  await page.goto(`${mainnetOrigin}/ledgers/${scopedRowIds.ledger}`);
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  const bytes = monitor.scriptBytes();
  test.info().annotations.push({ type: "initial-js-bytes", description: String(bytes) });
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThan(650_000);
  await page.clock.runFor(10_000);
  await page.waitForLoadState("networkidle");
  expect(monitor.batches).toEqual([]);
  expect(monitor.faroRequests()).toBe(0);
});

test("Mainnet reports script and Orion failures without raw page, script, or response details", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  const account = scopedRowIds.account;
  const failedPath = `/api/orion/accounts/${account}`;
  await page.route(url => url.origin === mainnetOrigin && url.pathname === failedPath, route => route.fulfill({
    status: 503,
    headers: { "cf-ray": ray, "x-orion-read-failure": "upstream_http" },
    json: { detail: privateBody },
  }));
  await page.goto(`${mainnetOrigin}/accounts/${account}?monitoring_probe=${privateQuery}#${privateFragment}`);
  await expect.poll(monitor.reports).toContainEqual(expect.objectContaining({
    name: "orion_read_failed", page: `${mainnetOrigin}/accounts`,
    resource: "accounts", outcome: "http_error", http_status: "503", cf_ray: ray, relay_failure: "upstream_http",
  }));
  await reportScriptError(page);
  await expect.poll(monitor.reports).toContainEqual({
    name: "browser_error", page: `${mainnetOrigin}/accounts`, kind: "script_error",
    script: `${mainnetOrigin}/_next/static/chunks/test.js`, line: 42, column: 8,
  });
  const wire = JSON.stringify(monitor.batches);
  for (const privateValue of [account, privateQuery, privateFragment, privateBody]) expect(wire).not.toContain(privateValue);
  expect(monitor.destinations.every(destination => destination === mainnetOrigin)).toBe(true);
  expect(monitor.faroRequests()).toBe(0);
});

test("browser reports stay disabled on loopback, sandbox origins and private tools", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await page.clock.install();
  for (const origin of [monitor.loopback.origin, sandboxOrigin]) {
    await page.goto(`${origin}/ledgers/${scopedRowIds.ledger}`);
    await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
    await reportScriptError(page);
    await page.clock.runFor(10_000);
    await page.waitForLoadState("networkidle");
  }
  await page.goto(`${mainnetOrigin}/tools`);
  const xdr = page.getByRole("textbox", { name: "Base64 XDR", exact: true });
  await xdr.fill(privateBody);
  await expect(xdr).toHaveValue(privateBody);
  await reportScriptError(page);
  await page.clock.runFor(10_000);
  await page.waitForLoadState("networkidle");
  expect(monitor.batches).toEqual([]);
  expect(monitor.faroRequests()).toBe(0);
});

test("a recovered script request stays separate from a chunk error reported by the app", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  const script = `${mainnetOrigin}/_next/static/chunks/monitoring-probe.js`;
  let attempts = 0;
  await page.route(url => url.origin + url.pathname === script, route => {
    attempts++;
    return route.fulfill({
      status: attempts === 1 ? 503 : 200,
      contentType: "text/javascript",
      body: attempts === 1 ? "" : "void 0",
    });
  });
  await page.goto(`${mainnetOrigin}/ledgers/${scopedRowIds.ledger}`);
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  const results = await page.evaluate(async source => {
    const load = () => new Promise<string>(resolve => {
      const element = document.createElement("script");
      element.src = source;
      for (const type of ["load", "error"]) {
        element.addEventListener(type, () => { element.remove(); resolve(type); }, { once: true });
      }
      document.head.append(element);
    });
    return [await load(), await load()];
  }, `${script}?private=${privateQuery}`);
  expect(results).toEqual(["error", "load"]);
  await expect.poll(monitor.reports).toContainEqual({
    name: "script_load_attempt_failed", page: `${mainnetOrigin}/ledgers`, script,
  });
  expect(monitor.reports().filter(report => report.kind === "chunk_load_failed")).toEqual([]);

  await page.evaluate(query => {
    for (let index = 0; index < 20; index++) {
      const reason = new Error(`Failed to load chunk static/chunks/unavailable-probe.js?private=${query} from module 42`);
      reason.name = "ChunkLoadError";
      window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { reason, promise: Promise.resolve() }));
    }
  }, privateQuery);
  await expect.poll(monitor.reports).toContainEqual({
    name: "browser_error", page: `${mainnetOrigin}/ledgers`, kind: "chunk_load_failed",
    script: `${mainnetOrigin}/_next/static/chunks/unavailable-probe.js`,
  });
  expect(monitor.reports().filter(report => report.kind === "chunk_load_failed")).toHaveLength(1);
  expect(JSON.stringify(monitor.batches)).not.toContain(privateQuery);
  expect(monitor.faroRequests()).toBe(0);
});
