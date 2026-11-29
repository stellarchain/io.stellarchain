"use client";

import { useLayoutEffect, useRef, type MouseEvent, type RefObject } from "react";

/** Restore focus when recovery removes its button and the reader has stayed with it. */
export function useRecoveryFocus(region: RefObject<HTMLElement | null> | undefined, unresolved: boolean) {
  const retryButton = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const button = retryButton.current;
    if (!region || unresolved || !button) return;
    retryButton.current = null;
    if (document.activeElement === document.body || document.activeElement === button)
      region.current?.focus({ preventScroll: true });
  }, [region, unresolved]);
  return (event?: MouseEvent<HTMLButtonElement>) => {
    const button = event?.currentTarget;
    retryButton.current = button && button === document.activeElement ? button : null;
  };
}
