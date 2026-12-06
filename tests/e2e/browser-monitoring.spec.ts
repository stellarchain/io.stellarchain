import { request as requestHttp } from "node:http";
import { gunzipSync } from "node:zlib";
import { expect, test, type Page, type Route } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const mainnetOrigin = "https://stellarchain.io";
const collector = process.env.NEXT_PUBLIC_FARO_URL;
const privateQuery = "private-query-value-for-monitoring-test";
const privateFragment = "private-fragment-for-monitoring-test";
const privateBody = "private-upstream-body-for-monitoring-test";
const ray = "a65689d11f526316-LHR";

type Batch = {
  meta?: { page?: { url?: string }; view?: { name?: string } };
  events?: { name: string; attributes?: Record<string, string> }[];
  measurements?: { type: string; values?: Record<string, number> }[];
  exceptions?: { type: string; stacktrace?: { frames: { filename: string; lineno?: number }[] } }[];
};

test.skip(!collector || process.env.NEXT_PUBLIC_FARO_SAMPLE_RATE !== "1" || !process.env.PLAYWRIGHT_OUTAGE_PROXY,
  "Run the provider-outage suite against a Mainnet production build with NEXT_PUBLIC_FARO_URL and NEXT_PUBLIC_FARO_SAMPLE_RATE=1.");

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
  const batches: Batch[] = [];
  let scriptBytes = 0;
  let collectorRequests = 0;
  const context = page.context();
  // Block any unmocked external traffic before visiting either origin.
  await context.route(() => true, route => route.abort());
  await context.route(url => url.origin === loopback.origin, route => route.continue());
  await context.route(url => url.origin === mainnetOrigin, route => serveFromLoopback(route, loopback, bytes => {
    scriptBytes += bytes;
  }));
  await context.route(url => url.href === collector, route => {
    collectorRequests++;
    const request = route.request();
    const headers = request.headers();
    if (request.method() === "POST") {
      const body = request.postDataBuffer();
      if (!body) throw Error("The browser collector received an empty body.");
      const json = headers["content-encoding"] === "gzip" ? gunzipSync(body) : body;
      batches.push(JSON.parse(json.toString("utf8")) as Batch);
    }
    return route.fulfill({ status: 204, headers: {
      "access-control-allow-origin": headers.origin ?? mainnetOrigin,
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": headers["access-control-request-headers"] ?? "content-type",
    } });
  });
  await installScopedRowFixtures(page);
  return { batches, loopback, scriptBytes: () => scriptBytes, collectorRequests: () => collectorRequests };
}

test("the enabled Mainnet build reports Web Vitals within the initial ledger bundle budget", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  const { batches } = monitor;
  const ledger = scopedRowIds.ledger;
  await page.goto(`${mainnetOrigin}/ledgers/${ledger}?monitoring_probe=${privateQuery}#${privateFragment}`);
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  const bytes = monitor.scriptBytes();
  test.info().annotations.push({ type: "initial-js-bytes", description: String(bytes) });
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThan(650_000);

  await expect.poll(() => batches.flatMap(batch => batch.measurements ?? []).some(measurement =>
    measurement.type === "web-vitals" && Object.values(measurement.values ?? {}).some(Number.isFinite),
  )).toBe(true);
  await expect.poll(() => batches.flatMap(batch => batch.events ?? [])).toContainEqual(expect.objectContaining({
    name: "live_feed", attributes: expect.objectContaining({ state: "snapshot_fallback" }),
  }));
  await page.evaluate(message => window.dispatchEvent(new ErrorEvent("error", {
    message, filename: `${location.origin}/_next/static/chunks/test.js?data=${message}`, lineno: 42, colno: 8,
  })), privateBody);
  await expect.poll(() => batches.flatMap(batch => batch.exceptions ?? [])).toContainEqual(expect.objectContaining({
    type: "script_error", stacktrace: { frames: [expect.objectContaining({
      filename: `${mainnetOrigin}/_next/static/chunks/test.js`, lineno: 42,
    })] },
  }));
  const pages = batches.flatMap(batch => [batch.meta?.page?.url, batch.meta?.view?.name]);
  expect(pages.some(name => name?.includes("ledgers"))).toBe(true);
  const wire = JSON.stringify(batches);
  expect(wire).not.toContain(`/ledgers/${ledger}`);
  expect(wire).not.toContain(privateQuery);
  expect(wire).not.toContain(privateFragment);
  expect(wire).not.toContain(privateBody);
});

test("Mainnet reports a failed Orion read without its record identity or response body", async ({ page, baseURL }) => {
  const { batches } = await observe(page, baseURL);
  const account = scopedRowIds.account;
  const failedPath = `/api/orion/accounts/${account}`;
  await page.route(url => url.origin === mainnetOrigin && url.pathname === failedPath, route => route.fulfill({
    status: 503,
    headers: { "cf-ray": ray, "x-orion-read-failure": "upstream_http" },
    json: { detail: privateBody },
  }));
  await page.goto(`${mainnetOrigin}/accounts/${account}?monitoring_probe=${privateQuery}#${privateFragment}`);
  await expect.poll(() => batches.flatMap(batch => batch.events ?? [])).toContainEqual(expect.objectContaining({
    name: "orion_read_failed",
    attributes: expect.objectContaining({
      resource: "accounts", outcome: "http_error", http_status: "503", cf_ray: ray, relay_failure: "upstream_http",
    }),
  }));
  const wire = JSON.stringify(batches);
  for (const privateValue of [account, privateQuery, privateFragment, privateBody]) expect(wire).not.toContain(privateValue);
});

test("the collector receives nothing on loopback or in the local tools workspace", async ({ page, baseURL }) => {
  const { collectorRequests, loopback } = await observe(page, baseURL);
  await page.clock.install();
  await page.goto(`${loopback.origin}/ledgers/${scopedRowIds.ledger}`);
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await page.clock.runFor(10_000);
  await page.waitForLoadState("networkidle");
  expect(collectorRequests()).toBe(0);

  await page.goto(`${mainnetOrigin}/tools`);
  const xdr = page.getByRole("textbox", { name: "Base64 XDR", exact: true });
  await xdr.fill(privateBody);
  await expect(xdr).toHaveValue(privateBody);
  await page.clock.runFor(10_000);
  await page.waitForLoadState("networkidle");
  expect(collectorRequests()).toBe(0);
});

test("a recovered script request stays separate from a chunk error reported by the app", async ({ page, baseURL }) => {
  const { batches } = await observe(page, baseURL);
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
  await expect.poll(() => batches.flatMap(batch => batch.events ?? [])).toContainEqual(expect.objectContaining({
    name: "script_load_attempt_failed", attributes: { page: `${mainnetOrigin}/ledgers`, script },
  }));
  const attemptExceptions = batches.flatMap(batch => batch.exceptions ?? [])
    .filter(exception => exception.type === "script_load_failed" || exception.type === "chunk_load_failed");
  expect(attemptExceptions).toEqual([]);

  await page.evaluate(query => {
    const reason = new Error(`Failed to load chunk static/chunks/unavailable-probe.js?private=${query} from module 42`);
    reason.name = "ChunkLoadError";
    window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { reason, promise: Promise.resolve() }));
  }, privateQuery);
  await expect.poll(() => batches.flatMap(batch => batch.exceptions ?? [])).toContainEqual(expect.objectContaining({
    type: "chunk_load_failed", stacktrace: { frames: [expect.objectContaining({
      filename: `${mainnetOrigin}/_next/static/chunks/unavailable-probe.js`,
    })] },
  }));
  expect(JSON.stringify(batches)).not.toContain(privateQuery);
});
