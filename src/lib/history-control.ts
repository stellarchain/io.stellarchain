/** Per-consumer lifecycle gates; shared in-flight reads remain independent. */
export interface HistoryReadControl {
  signal?: AbortSignal;
  beforePage?: () => Promise<void>;
}

/** Scope the pagination consumer without canceling the shared page request. */
export function controlledHistoryRead<T>(
  control: HistoryReadControl,
  read: (path: string) => Promise<T>,
) {
  return async (path: string): Promise<T> => {
    control.signal?.throwIfAborted();
    await control.beforePage?.();
    control.signal?.throwIfAborted();
    const page = await read(path);
    control.signal?.throwIfAborted();
    return page;
  };
}
