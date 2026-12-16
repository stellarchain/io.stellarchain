import { strict as assert } from "node:assert";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { googleFrameResponse } from "../src/lib/google-frame";
import { explorerActions, googleFrameOrigin, subscribeMeasurements, trackExplorerAction, trackVital } from "../src/lib/google-events";
import { readFileSync } from "node:fs";

const pagePaths = [...Object.keys(JSON.parse(readFileSync("scripts/route-budget.json", "utf8")).routes), "/ledgers/65361580?tab=operations"];
const main = "https://stellarchain.io";
const frame = (headers: HeadersInit = {}, path = "/", method = "GET") => googleFrameResponse(
  new Request(googleFrameOrigin + path, { method, headers: { "sec-fetch-dest": "iframe", ...headers } }),
);

test("the isolated tag document is frame-only and rejects referrers, URL data and browser opt-outs", () => {
  for (const denied of [frame({ dnt: "1" }), frame({ "sec-gpc": "1" }), frame({ referer: main }),
    frame({ "sec-fetch-dest": "document" }), frame({}, "/?q=private"), frame({}, "/unknown"), frame({}, "/", "POST")])
    assert.equal(denied.status, 404);
  const response = frame();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  const csp = response.headers.get("content-security-policy")!;
  assert.ok(csp.includes("frame-ancestors " + main));
  assert.ok(csp.includes("default-src 'none'"));
  assert.ok(!csp.includes("*") && !csp.includes("unsafe-"));
});

test("only approved Mainnet messages can start Google or produce page views, actions and vitals", async () => {
  const parent = {};
  const scripts: string[] = [];
  let message!: (event: { origin: string; source: object; data: object }) => void;
  const context = {
    parent,
    document: { createElement: () => ({}), head: { appendChild: (element: { src: string }) => scripts.push(element.src) } },
    addEventListener: (name: string, handler: typeof message) => {
      assert.equal(name, "message");
      message = handler;
    },
  };
  const source = (await frame().text()).match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)![1];
  runInNewContext("var window = this;" + source, context);
  const commands = () => Array.from((context as typeof context & { dataLayer: IArguments[] }).dataLayer, args => Array.from(args));
  const send = (data: object, origin = main, source = parent) => message({ origin, source, data });
  const first = { name: "page_view", label: "/validators" };
  send(first, "https://testnet.stellarchain.io");
  send(first, main, {});
  send({ ...first, label: "/accounts/private-marker" });
  send({ name: "share", label: "/" });
  assert.equal(scripts.length, 0);
  assert.equal(commands().length, 0);
  for (const label of pagePaths) send({ name: "page_view", label, referrer: "private-marker" });
  for (const name of explorerActions) send({ name, label: "/watchlist", value: "private-marker" });
  send({ name: "web_vital_lcp", label: "/", value: 345 });
  send({ name: "web_vital_cls", label: "/", value: "private-marker" });
  send({ name: "web_vital_lcp", label: "/", value: Infinity });
  send({ name: "private-marker", label: "/" });
  assert.deepEqual(scripts, ["https://www.googletagmanager.com/gtag/js?id=G-HJ4KD73KKX"]);
  const events = commands().filter(([command]) => command === "event");
  assert.equal(events.length, pagePaths.length + explorerActions.length + 1);
  assert.deepEqual(events.slice(0, pagePaths.length).map(event => event[2].page_location), pagePaths.map(label => main + label));
  assert.equal(events.at(-1)?.[2].value, 345);
  assert.ok(!JSON.stringify(commands()).includes("private-marker"));
});

test("measurements stop on withdrawal and only carry public paths and bounded metric values", t => {
  const account = pagePaths.find(path => path.startsWith("/accounts/"))!;
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL(main + account + "?q=private-marker") });
  t.after(() => Reflect.deleteProperty(globalThis, "location"));
  const events: object[] = [];
  trackExplorerAction("share");
  const stop = subscribeMeasurements(event => events.push(event));
  t.after(stop);
  trackExplorerAction("share");
  trackVital("CLS", 0.1234, "/tools");
  trackVital("INP", 240.3, account);
  trackVital("unknown", 2, "/tools");
  trackVital("LCP", NaN, "/tools");
  trackVital("LCP", 2, "/unknown");
  stop();
  trackExplorerAction("search_select");
  trackVital("FCP", 200, "/tools");
  assert.deepEqual(events, [
    { name: "share", label: account },
    { name: "web_vital_cls", label: "/tools", value: 123 },
    { name: "web_vital_inp", label: account, value: 240 },
  ]);
});
