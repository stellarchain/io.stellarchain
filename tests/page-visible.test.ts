import assert from "node:assert/strict";
import { test } from "node:test";
import { waitForPageVisible } from "../src/hooks/use-page-visible";

test("foreground waits release their own listeners on abort or on becoming visible", async (t) => {
  const events = new EventTarget();
  const listeners = new Set<EventListener>();
  let hidden = true;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      get hidden() { return hidden; },
      addEventListener(type: string, listener: EventListener) {
        listeners.add(listener);
        events.addEventListener(type, listener);
      },
      removeEventListener(type: string, listener: EventListener) {
        listeners.delete(listener);
        events.removeEventListener(type, listener);
      },
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  });

  const leaving = new AbortController();
  const remaining = new AbortController();
  const reason = new DOMException("The reader left the page.", "AbortError");
  const cancelled = assert.rejects(waitForPageVisible(leaving.signal), error => error === reason);
  const foreground = waitForPageVisible(remaining.signal);
  assert.equal(listeners.size, 2);
  leaving.abort(reason);
  await cancelled;
  assert.equal(listeners.size, 1);

  events.dispatchEvent(new Event("visibilitychange"));
  assert.equal(listeners.size, 1);
  hidden = false;
  events.dispatchEvent(new Event("visibilitychange"));
  await foreground;
  assert.equal(listeners.size, 0);

  await assert.rejects(waitForPageVisible(leaving.signal), error => error === reason);
  await waitForPageVisible(remaining.signal);
  assert.equal(listeners.size, 0);
});
