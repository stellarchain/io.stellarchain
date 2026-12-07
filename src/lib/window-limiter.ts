/**
 * A fixed-window counter held by this process: `limit` permits per key in
 * each `periodMs`. It bounds one process only, so a deployment with many
 * isolates needs the platform's limiter in front of it.
 */
export function windowLimiter(limit: number, periodMs: number, { maxKeys = 1024, now = Date.now }: { maxKeys?: number; now?: () => number } = {}) {
  const windows = new Map<string, { start: number; count: number }>();
  return async (key: string): Promise<boolean> => {
    const at = now();
    const open = windows.get(key);
    if (open && at - open.start < periodMs) return ++open.count <= limit;
    windows.delete(key);
    if (windows.size >= maxKeys) {
      for (const [seen, window] of windows) if (at - window.start >= periodMs) windows.delete(seen);
      // Still full of open windows: the oldest gives way. Resetting a key this way takes `maxKeys` other keys.
      if (windows.size >= maxKeys) windows.delete(windows.keys().next().value!);
    }
    windows.set(key, { start: at, count: 1 });
    return limit >= 1;
  };
}
