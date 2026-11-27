"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

// Keep unrelated workspaces out of the initial download, then restore Next's
// prefetching when a pointer or keyboard user shows navigation intent.
export function NavigationLink({ prefetch, onMouseEnter, onFocus, ...props }: ComponentProps<typeof Link>) {
  const [active, setActive] = useState(false);
  return <Link {...props} prefetch={prefetch ?? (active ? null : false)}
    onMouseEnter={event => { setActive(true); onMouseEnter?.(event); }}
    onFocus={event => { setActive(true); onFocus?.(event); }} />;
}
