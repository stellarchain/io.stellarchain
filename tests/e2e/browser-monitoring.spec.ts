import { request as requestHttp } from "node:http";
import { gunzipSync } from "node:zlib";
import { expect, test, type Page, type Route } from "@playwright/test";
import routeBudget from "../../scripts/route-budget.json";
import { googleFrameResponse } from "../../src/lib/google-frame";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

const mainnetOrigin = "https://stellarchain.io";
const sandboxOrigin = "https://testnet.stellarchain.io";
const errorPath = "/api/telemetry/browser";
const pagePath = "/api/telemetry/page";
const frameOrigin = "https://stellarchain-measurement.stellarchain.workers.dev";
const googleFrame = frameOrigin + "/";
const googleTag = "https://www.googletagmanager.com/gtag/js?id=G-HJ4KD73KKX";
const ledgerPath = `/ledgers/${scopedRowIds.ledger}`;
const privateQuery = "private-query-value-for-monitoring-test";
const privateFragment = "private-fragment-for-monitoring-test";
const privateBody = "private-upstream-body-for-monitoring-test";
const ray = "a65689d11f526316-LHR";

type Report = { name: string; page: string; kind?: string; state?: string; sampled?: boolean };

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

async function observe(page: Page, baseURL: string | undefined, sampleVitals = false) {
  const loopback = new URL(baseURL ?? "http://localhost:3000");
  if (loopback.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(loopback.hostname)) {
    throw Error("Use a loopback production build for the browser monitoring tests.");
  }
  await page.addInitScript(sample => {
    const random = Math.random;
    Math.random = () => sample ? random() * 0.04 : 0.05 + random() * 0.94;
    if (sample) {
      const observe = PerformanceObserver.prototype.observe;
      PerformanceObserver.prototype.observe = function (options) {
        observe.call(this, options);
        if (options?.type === "largest-contentful-paint") Reflect.set(window, "__observingLcp", true);
      };
    }
  }, sampleVitals);
  const batches: { reports: Report[] }[] = [];
  const pageViews: string[] = [];
  const googleRequests: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.origin === frameOrigin || /(^|\.)(googletagmanager|google-analytics)\.com$/.test(url.hostname)) {
      googleRequests.push(request.url());
    }
  });
  const destinations: string[] = [];
  let scriptBytes = 0;
  let faroRequests = 0;
  const context = page.context();
  // Block unmocked external traffic, including analytics and upstream traffic.
  await context.route(() => true, route => route.abort());
  await context.route(url => url.origin === loopback.origin, route => route.continue());
  await context.route(url => url.origin === mainnetOrigin || url.origin === sandboxOrigin, route =>
    serveFromLoopback(route, loopback, bytes => { scriptBytes += bytes; }));
  await context.route(url => url.pathname === pagePath, async route => {
    const request = route.request();
    const headers = await request.allHeaders();
    expect(request.url()).toBe(mainnetOrigin + pagePath);
    expect(request.method()).toBe("POST");
    expect(request.postDataBuffer()?.length ?? 0).toBe(0);
    expect(headers.origin).toBe(mainnetOrigin);
    for (const header of ["cookie", "authorization", "referer"]) expect(headers).not.toHaveProperty(header);
    for (const value of [privateQuery, privateFragment, privateBody]) {
      expect(JSON.stringify(headers)).not.toContain(value);
    }
    const { "x-public-page": path, ...otherHeaders } = headers;
    for (const value of [scopedRowIds.account, String(scopedRowIds.ledger)]) {
      expect(JSON.stringify(otherHeaders)).not.toContain(value);
    }
    pageViews.push(path);
    await route.fulfill({ status: 202 });
  });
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
    expect(Object.keys(batch).sort()).toEqual(batch.release ? ["release", "reports"] : ["reports"]);
    if (batch.release) expect(batch.release).toMatch(/^[a-f0-9]{7,40}$/);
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
  return { batches, pageViews, googleRequests, loopback, destinations, scriptBytes: () => scriptBytes, faroRequests: () => faroRequests,
    reports: () => batches.flatMap(batch => batch.reports) };
}

async function installGoogleFrame(page: Page) {
  // Exercise the dedicated Worker's real frame, headers and bootstrap without contacting Google.
  await page.context().route(googleFrame, async route => {
    const headers = await route.request().allHeaders();
    expect(headers).not.toHaveProperty("referer");
    // Chromium adds Fetch Metadata after Playwright intercepts navigation.
    expect(route.request().isNavigationRequest()).toBe(true);
    expect(route.request().frame().parentFrame()).toBe(page.mainFrame());
    headers["sec-fetch-dest"] ??= "iframe";
    const response = googleFrameResponse(new Request(route.request().url(), { headers }));
    expect(response.status).toBe(200);
    await route.fulfill({
      status: response.status, headers: Object.fromEntries(response.headers), body: await response.text(),
    });
  });
  await page.route(googleTag, async route => {
    expect(route.request().frame().url()).toBe(googleFrame);
    expect(await route.request().allHeaders()).not.toHaveProperty("referer");
    await route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: "void 0" });
  });
}

function observedGoogle(page: Page) {
  const frame = page.frame({ url: googleFrame })!;
  const commands = () => frame.evaluate(() => {
    const layer = (window as typeof window & { dataLayer: IArguments[] }).dataLayer;
    return layer.map(entry => Array.from(entry));
  });
  const views = async () => (await commands()).filter(([command, name]) => command === "event" && name === "page_view");
  return { frame, commands, views };
}

const googleView = (path: string) => ["event", "page_view", expect.objectContaining({
  page_location: mainnetOrigin + path, page_title: path, page_referrer: "",
})];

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

test("a public Mainnet landing page counts once without referrer, cookies, private query or fragment", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await installHealthyLiveWorker(page);
  const directRequests: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).hostname === "stats.co") directRequests.push(request.url());
  });
  await page.clock.install();
  await page.context().addCookies([{ name: "private", value: privateQuery, url: mainnetOrigin }]);
  await page.goto(`${mainnetOrigin}/ledgers?probe=${privateQuery}#${privateFragment}`, {
    referer: `${mainnetOrigin}/search?q=${privateQuery}`,
  });
  await page.waitForLoadState("networkidle");
  await page.clock.runFor(3_000);
  await expect.poll(() => monitor.pageViews).toEqual(["/ledgers"]);
  await page.keyboard.press("Tab");
  await page.evaluate(query => history.pushState(null, "", "?changed=" + query), privateQuery);
  await page.mouse.wheel(0, 80);
  await page.keyboard.press("Tab");
  await page.clock.runFor(3_000);
  await page.waitForLoadState("networkidle");
  expect(monitor.pageViews).toEqual(["/ledgers"]);
  expect(directRequests).toEqual([]);
});

test("Validators waits for visibility and both analytics providers receive every Mainnet path", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await installHealthyLiveWorker(page);
  await installGoogleFrame(page);
  await page.addInitScript(() => {
    if (window === top) localStorage.setItem("stellarchain:google-analytics:v1", "allow-paths:" + (Date.now() - 60_000));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  });
  await page.clock.install();
  await page.goto(`${mainnetOrigin}/validators`);
  await page.waitForLoadState("networkidle");
  await page.clock.runFor(3_000);
  expect(monitor.pageViews).toEqual([]);
  expect(monitor.googleRequests).not.toContain(googleTag);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => monitor.pageViews).toEqual(["/validators"]);

  await expect.poll(() => monitor.googleRequests).toEqual([googleFrame, googleTag]);
  const { views } = observedGoogle(page);
  await expect.poll(views).toEqual([googleView("/validators")]);

  // Compare the reported URLs to actual routes, independently of the code that builds the payloads.
  const routes = Object.keys(routeBudget.routes).filter(path => path !== "/validators");
  for (const pathname of routes) {
    const sent = page.waitForResponse(response => response.url() === mainnetOrigin + pagePath &&
      response.request().headers()["x-public-page"] === pathname, { timeout: 5_000 });
    await page.evaluate(path => history.pushState(null, "", path), pathname);
    await sent;
  }
  const paths = ["/validators", ...routes];
  expect(monitor.pageViews).toEqual(paths);
  await expect.poll(views).toEqual(paths.map(googleView));
});

test("healthy Mainnet views send no diagnostics and retain the initial ledger bundle budget", async ({ page, baseURL }) => {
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
  await expect.poll(() => monitor.pageViews).toEqual([ledgerPath]);
  await page.evaluate(() => {
    document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    document.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
  });
  await page.clock.runFor(3_000);
  await page.waitForLoadState("networkidle");
  expect(monitor.pageViews).toEqual([ledgerPath]);
  await page.keyboard.press("Tab");
  await page.mouse.wheel(0, 80);
  await page.keyboard.press("Tab");
  await page.clock.runFor(3_000);
  await page.waitForLoadState("networkidle");
  expect(monitor.pageViews).toEqual([ledgerPath]);
  expect(monitor.batches).toEqual([]);
  expect(monitor.faroRequests()).toBe(0);
});

test("sampled Web Vitals use the measured section without navigation details", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL, true);
  await installHealthyLiveWorker(page);
  await page.goto(`${mainnetOrigin}${ledgerPath}?probe=${privateQuery}#${privateFragment}`);
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  // The Playwright clock replaces browser performance entries. Use actual
  // timings and wait for Next's observer before completing the measurement.
  await page.waitForFunction(() => Reflect.get(window, "__observingLcp") === true);
  await page.keyboard.press("Tab");
  const samples = () => monitor.reports().filter(report => report.sampled === true);
  await expect.poll(samples).toContainEqual(expect.objectContaining({
    page: `${mainnetOrigin}/ledgers/[id]`, metric: "LCP", value: expect.any(Number), sampled: true,
  }));
  expect(JSON.stringify(samples())).not.toContain(privateQuery);
  expect(JSON.stringify(samples())).not.toContain(privateFragment);
});

test("Search and Watchlist send their paths without loading Stats.co or enabling diagnostics", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await installHealthyLiveWorker(page);
  const requests: string[] = [];
  await page.context().route(url => url.hostname === "stats.co", route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.clock.install();
  const search = `${mainnetOrigin}/search?q=${privateQuery}`;
  await page.context().addCookies([{ name: "private", value: privateQuery, url: mainnetOrigin }]);
  await page.goto(`${mainnetOrigin}/ledgers/${scopedRowIds.ledger}?probe=${privateQuery}#${privateFragment}`, { referer: search });
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await page.clock.runFor(3_000);
  await expect.poll(() => monitor.pageViews).toEqual([ledgerPath]);
  await page.keyboard.press("Tab");
  await page.evaluate(query => history.pushState(null, "", "?changed=" + query), privateQuery);
  await page.clock.runFor(3_000);
  await page.keyboard.press("Tab");
  await page.getByRole("contentinfo").getByRole("link", { name: "Watchlist", exact: true }).click();
  await expect(page).toHaveURL(`${mainnetOrigin}/watchlist`);
  await expect.poll(() => monitor.pageViews).toEqual([ledgerPath, "/watchlist"]);
  await reportScriptError(page);
  await page.clock.runFor(3_000);
  await page.keyboard.press("Tab");
  await page.goto(search);
  await expect(page.getByRole("heading", { name: "Search Stellar" })).toBeVisible();
  await reportScriptError(page);
  await page.clock.runFor(3_000);
  await page.keyboard.press("Tab");
  await page.waitForLoadState("networkidle");
  expect(requests).toEqual([]);
  await expect.poll(() => monitor.pageViews).toEqual([ledgerPath, "/watchlist", "/search"]);
  expect(monitor.reports()).toEqual([]);
});

test("declining Google Analytics persists while the first-party page count stays independent", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await installHealthyLiveWorker(page);
  await page.goto(mainnetOrigin + "/ledgers");
  const choices = page.getByRole("region", { name: "Google Analytics" });
  await expect(choices).toBeVisible();
  await expect.poll(() => monitor.pageViews).toEqual(["/ledgers"]);
  expect(monitor.googleRequests).toEqual([]);
  await choices.getByRole("button", { name: "Decline" }).click();
  await expect(choices).toBeHidden();
  await page.reload();
  await expect.poll(() => monitor.pageViews).toEqual(["/ledgers", "/ledgers"]);
  await expect(choices).toBeHidden();
  await expect(page.getByRole("button", { name: "Analytics preferences" })).toBeVisible();
  expect(monitor.googleRequests).toEqual([]);
});

test("Google receives public paths and tabs after renewed opt-in and stops on withdrawal", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await installHealthyLiveWorker(page);
  await installGoogleFrame(page);
  // The previous opt-in explicitly excluded record IDs.
  await page.addInitScript(() => {
    const key = "stellarchain:google-analytics:v1";
    if (window === top && !localStorage.getItem(key)) localStorage.setItem(key, "allow:" + Date.now());
  });
  const ledgerTab = ledgerPath + "?tab=operations";
  await page.goto(`${mainnetOrigin}${ledgerTab}&q=${privateQuery}#${privateFragment}`, {
    referer: `${mainnetOrigin}/search?q=${privateQuery}`,
  });
  const choices = page.getByRole("region", { name: "Google Analytics" });
  await expect.poll(() => monitor.pageViews).toEqual([ledgerTab]);
  expect(monitor.googleRequests).toEqual([]);
  await expect(choices).toBeVisible();
  await choices.getByRole("button", { name: "Allow" }).click();
  await expect.poll(() => monitor.googleRequests).toEqual([googleFrame, googleTag]);
  const { frame, commands, views } = observedGoogle(page);
  expect(await frame.evaluate(() => [self.origin, document.referrer])).toEqual([frameOrigin, ""]);
  expect(await frame.evaluate(() => {
    try { return parent.document.title; }
    catch (error) { return error instanceof DOMException ? error.name : "unknown"; }
  })).toBe("SecurityError");
  await expect.poll(views).toEqual([googleView(ledgerTab)]);
  const config = await commands();
  expect(config).toContainEqual(["consent", "default", expect.objectContaining({
    ad_storage: "denied", ad_personalization: "denied", ad_user_data: "denied",
  })]);
  expect(config).toContainEqual(["config", "G-HJ4KD73KKX", expect.objectContaining({
    send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
  })]);
  await page.evaluate(query => history.pushState(null, "", "?tab=effects&changed=" + query), privateQuery);
  await page.waitForLoadState("networkidle");
  expect(await views()).toEqual([googleView(ledgerTab)]);
  const nextLedger = `/ledgers/${scopedRowIds.ledger + 1}`;
  const account = `/accounts/${scopedRowIds.account}`;
  await page.evaluate(path => history.pushState(null, "", path), nextLedger);
  await expect.poll(views).toEqual([googleView(ledgerTab), googleView(nextLedger)]);
  await page.evaluate(path => history.pushState(null, "", path), account);
  await expect.poll(views).toEqual([googleView(ledgerTab), googleView(nextLedger), googleView(account)]);
  const data = JSON.stringify(await commands());
  for (const value of [privateQuery, privateFragment, privateBody]) {
    expect(data).not.toContain(value);
  }
  await page.getByRole("button", { name: "Analytics preferences" }).click();
  await choices.getByRole("button", { name: "Decline" }).click();
  await expect.poll(() => frame.isDetached()).toBe(true);
  await page.goto(mainnetOrigin + "/validators");
  await expect.poll(() => monitor.pageViews).toEqual([ledgerTab, nextLedger, account, "/validators"]);
  expect(monitor.googleRequests).toEqual([googleFrame, googleTag]);
});

for (const [signal, value] of [["doNotTrack", "1"], ["globalPrivacyControl", true]] as const) {
  test(`Mainnet omits page counts and performance sampling when ${signal} is enabled`, async ({ page, baseURL }) => {
    const monitor = await observe(page, baseURL, true);
    await installHealthyLiveWorker(page);
    await page.addInitScript(({ signal, value }) => {
      Object.defineProperty(navigator, signal, { value });
      // A browser opt-out overrides a previously saved opt-in.
      if (window === top) localStorage.setItem("stellarchain:google-analytics:v1", "allow-paths:" + (Date.now() - 60_000));
    }, { signal, value });
    await page.goto(`${mainnetOrigin}/ledgers`);
    await page.waitForFunction(() => Reflect.get(window, "__observingLcp") === true);
    await page.keyboard.press("Tab");
    // Wait through the diagnostics batching window after the trusted input.
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 1_500)));
    await page.waitForLoadState("networkidle");
    expect(monitor.pageViews).toEqual([]);
    expect(monitor.reports().some(report => report.sampled === true)).toBe(false);
    expect(monitor.googleRequests).toEqual([]);
    await expect(page.getByRole("region", { name: "Google Analytics" })).toBeHidden();
  });
}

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
    name: "orion_read_failed", page: `${mainnetOrigin}/accounts/[id]`,
    resource: "accounts", outcome: "http_error", http_status: "503", cf_ray: ray, relay_failure: "upstream_http",
  }));
  await reportScriptError(page);
  await expect.poll(monitor.reports).toContainEqual({
    name: "browser_error", page: `${mainnetOrigin}/accounts/[id]`, kind: "script_error",
    script: `${mainnetOrigin}/_next/static/chunks/test.js`, line: 42, column: 8,
  });
  const wire = JSON.stringify(monitor.batches);
  for (const privateValue of [account, privateQuery, privateFragment, privateBody]) expect(wire).not.toContain(privateValue);
  expect(monitor.destinations.every(destination => destination === mainnetOrigin)).toBe(true);
  expect(monitor.faroRequests()).toBe(0);
});

test("loopback and sandbox send nothing and Mainnet tools send only the page path", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await page.clock.install();
  for (const origin of [monitor.loopback.origin, sandboxOrigin]) {
    await page.goto(`${origin}/ledgers`);
    await page.waitForLoadState("networkidle");
    await page.clock.runFor(3_000);
    await page.goto(`${origin}/ledgers/${scopedRowIds.ledger}`);
    await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
    await reportScriptError(page);
    await page.clock.runFor(10_000);
    await page.keyboard.press("Tab");
    await page.waitForLoadState("networkidle");
  }
  expect(monitor.pageViews).toEqual([]);
  expect(monitor.googleRequests).toEqual([]);
  await page.goto(`${mainnetOrigin}/tools`);
  const xdr = page.getByRole("textbox", { name: "Base64 XDR", exact: true });
  await xdr.fill(privateBody);
  await expect(xdr).toHaveValue(privateBody);
  await reportScriptError(page);
  await page.clock.runFor(10_000);
  await page.waitForLoadState("networkidle");
  await expect.poll(() => monitor.pageViews).toEqual(["/tools"]);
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
    name: "script_load_attempt_failed", page: `${mainnetOrigin}/ledgers/[id]`, script,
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
    name: "browser_error", page: `${mainnetOrigin}/ledgers/[id]`, kind: "chunk_load_failed",
    script: `${mainnetOrigin}/_next/static/chunks/unavailable-probe.js`,
  });
  expect(monitor.reports().filter(report => report.kind === "chunk_load_failed")).toHaveLength(1);
  expect(JSON.stringify(monitor.batches)).not.toContain(privateQuery);
  expect(monitor.faroRequests()).toBe(0);
});

test("runtime diagnostics use bounded safe app frames and identify broken stylesheets", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  const stylesheet = `${mainnetOrigin}/_next/static/chunks/monitoring-probe.css`;
  await page.route(url => url.origin + url.pathname === stylesheet, route => route.fulfill({ status: 503 }));
  await page.goto(`${mainnetOrigin}/ledgers/${scopedRowIds.ledger}`);
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await page.evaluate(({ css, secret }) => {
    const node = document.createElement("link");
    node.rel = "stylesheet";
    node.href = `${css}?private=${secret}`;
    document.head.append(node);
    const error = new TypeError(secret);
    error.stack = `TypeError: ${secret}\n  at value (${location.origin}/_next/static/chunks/cdc2599b.js:71:15)`;
    window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { reason: error, promise: Promise.resolve() }));
    window.dispatchEvent(new ErrorEvent("error", { filename: "https://ads.example/private.js", error: new RangeError(secret) }));
  }, { css: stylesheet, secret: privateBody });
  await expect.poll(monitor.reports).toContainEqual({
    name: "stylesheet_load_failed", page: `${mainnetOrigin}/ledgers/[id]`, stylesheet,
  });
  await expect.poll(monitor.reports).toContainEqual({
    name: "browser_error", page: `${mainnetOrigin}/ledgers/[id]`, kind: "unhandled_rejection", error_type: "TypeError",
    script: `${mainnetOrigin}/_next/static/chunks/cdc2599b.js`, line: 71, column: 15,
    frames: "/_next/static/chunks/cdc2599b.js:71:15",
  });
  const wire = JSON.stringify(monitor.batches);
  for (const value of [privateBody, "RangeError", "ads.example"]) expect(wire).not.toContain(value);
});

test("the initial live snapshot reports blockage and recovery separately from a stream stall", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  await installHealthyLiveWorker(page);
  let fail = true;
  await page.route(url => url.origin === mainnetOrigin && url.pathname === "/api/orion/ledgers" &&
    url.searchParams.get("limit") === "60", route => {
    if (!fail) return route.fallback();
    fail = false;
    return route.fulfill({ status: 503, json: { detail: privateBody } });
  });
  await page.goto(`${mainnetOrigin}/ledgers/${scopedRowIds.ledger}`);
  await expect.poll(() => monitor.reports().filter(report => report.name === "live_feed").map(report => report.state))
    .toEqual(["initial_snapshot_failed", "initial_snapshot_recovered"]);
  expect(JSON.stringify(monitor.batches)).not.toContain(privateBody);
});

test("a decompiler failure reports its stage and keeps worker details local", async ({ page, baseURL }) => {
  const monitor = await observe(page, baseURL);
  const contractId = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const wasmHash = "93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476";
  const path = `/api/orion/contracts/${contractId}`;
  const code = { contract_id: contractId, executable_type: "wasm", wasm_hash: wasmHash, wasm_size_bytes: 8 };
  await page.route(url => url.pathname === path, route => route.fulfill({ json: code }));
  await page.route(url => url.pathname === path + "/code", route => route.fulfill({
    json: { ...code, wasm_base64: "AGFzbQEAAAA=" },
  }));
  await page.route(url => url.pathname === "/decompiler/worker.js", route => route.fulfill({
    contentType: "text/javascript",
    body: `self.onmessage = ({ data: { runId, force } }) => self.postMessage(force
      ? { runId, type: "error", error: ${JSON.stringify(privateBody)} }
      : { runId, type: "progress", stage: 1, completed: 0, total: 0 });`,
  }));

  await page.goto(`${mainnetOrigin}/contracts/${contractId}/code`);
  const running = page.getByRole("region", { name: "Live contract decompilation" });
  await expect(running.getByText("Read WASM…", { exact: true })).toBeVisible();
  await running.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText("Decompilation stopped", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start again", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: privateBody })).toBeVisible();

  const workflowReports = () => monitor.reports().filter(report => report.name === "workflow_failed");
  await expect.poll(workflowReports).toEqual([expect.objectContaining({
    name: "workflow_failed", page: `${mainnetOrigin}/contracts/[id]/[view]`, workflow: "decompiler", stage: "processing",
  })]);
  const serialized = JSON.stringify(monitor.batches);
  for (const privateValue of [privateBody, contractId, wasmHash]) expect(serialized).not.toContain(privateValue);
});
