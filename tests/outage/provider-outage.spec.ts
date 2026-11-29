import { expect, test } from "@playwright/test";

test("the outage lane blocks unmocked relays, direct requests and workers", async ({ page, request }) => {
  const ledger = "/api/horizon/ledgers?limit=1";
  expect((await request.get(ledger)).status()).toBe(502);
  expect((await page.request.get(ledger)).status()).toBe(502);
  expect((await request.get("/api/directory")).status()).toBe(503);
  expect((await request.get("http://playwright-outage.invalid/")).status()).toBe(503);

  await page.route("**/outage-probe", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto("/outage-probe");
  const statuses = await page.evaluate(async () => {
    function workerStatus(shared: boolean) {
      return new Promise<number>((resolve, reject) => {
        const url = URL.createObjectURL(new Blob([
          shared
            ? "onconnect = ({ ports: [port] }) => fetch('http://shared-worker-outage.invalid/').then(r => port.postMessage(r.status)).catch(() => port.postMessage(0))"
            : "fetch('http://worker-outage.invalid/').then(r => postMessage(r.status)).catch(() => postMessage(0))",
        ], { type: "text/javascript" }));
        const worker = shared ? new SharedWorker(url) : new Worker(url);
        const transport = worker instanceof SharedWorker ? worker.port : worker;
        const timeout = setTimeout(() => { dispose(); reject(new Error("Worker outage check timed out.")); }, 5000);
        const dispose = () => {
          clearTimeout(timeout);
          if (worker instanceof SharedWorker) worker.port.close();
          else worker.terminate();
          URL.revokeObjectURL(url);
        };
        transport.onmessage = event => { dispose(); resolve(event.data); };
        worker.onerror = () => { dispose(); reject(new Error("Worker outage check could not start.")); };
      });
    }
    return Promise.all([workerStatus(false), workerStatus(true)]);
  });
  expect(statuses).toEqual([503, 503]);
});
