import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createBrowserStorageChannel } from "../src/lib/browser-storage-channel";

function installBrowser(t: TestContext, events: EventTarget, storage: Pick<Storage, "getItem" | "setItem">) {
  for (const [key, value] of Object.entries({ window: events, localStorage: storage })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
}

test("storage subscribers see committed raw values and clean up both event listeners", (t) => {
  const channel = createBrowserStorageChannel("watchlist:key", "watchlist:change", "[]");
  assert.equal(channel.getServerSnapshot(), "[]");

  const events = new EventTarget();
  const stored = new Map<string, string>();
  installBrowser(t, events, {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => { stored.set(key, value); },
  });

  const observed: string[] = [];
  const stop = channel.subscribe(() => observed.push(channel.getSnapshot()));
  channel.write('[ "XLM" ]');
  events.dispatchEvent(new Event("another:change"));
  stored.set("watchlist:key", "");
  events.dispatchEvent(new Event("storage"));
  assert.deepEqual(observed, ['[ "XLM" ]', ""]);

  stop();
  channel.write("[]");
  events.dispatchEvent(new Event("storage"));
  assert.deepEqual(observed, ['[ "XLM" ]', ""]);
});

test("storage snapshots tolerate unavailable reads while rejected writes publish nothing", (t) => {
  const channel = createBrowserStorageChannel("investigations:key", "investigations:change", "");
  const events = new EventTarget();
  let allowRead = true, changes = 0;
  installBrowser(t, events, {
    getItem: () => {
      if (!allowRead) throw Error("Storage read refused");
      return null;
    },
    setItem: () => { throw Error("Storage write refused"); },
  });

  assert.equal(channel.read(), null);
  assert.equal(channel.getSnapshot(), "");
  allowRead = false;
  assert.throws(() => channel.read(), /Storage read refused/);
  assert.equal(channel.getSnapshot(), "");
  const stop = channel.subscribe(() => { changes++; });
  assert.throws(() => channel.write("{}"), /Storage write refused/);
  assert.equal(changes, 0);
  stop();
});
