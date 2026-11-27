"use client";

import { useCallback, useRef, useState } from "react";

/** Hold a bounded live window during reading, selection or keyboard interaction. */
export function useStableLiveCollection<T>(key: string, incoming: T[], fingerprint: string) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ key: string; rows: T[]; fingerprint: string }>();
  const active = held?.key === key ? held : undefined;
  const rows = active?.rows ?? incoming;
  const hold = useCallback(() => {
    if (incoming.length) setHeld(previous => previous?.key === key ? previous : { key, rows: incoming, fingerprint });
  }, [key, incoming, fingerprint]);
  const resume = useCallback(() => {
    setHeld(undefined);
    if (viewportRef.current) { viewportRef.current.scrollTop = 0; viewportRef.current.focus({ preventScroll: true }); }
  }, []);
  return { rows, hold, resume, viewportRef, pending: !!active && active.fingerprint !== fingerprint };
}
