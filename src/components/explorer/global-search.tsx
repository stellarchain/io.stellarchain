"use client";

import dynamic from "next/dynamic";
import { cloneElement, useEffect, useState, type MouseEventHandler, type ReactElement } from "react";
import { useStellarUi } from "./stellar-provider";

export function GlobalSearch({ children }: { children: ReactElement }) {
  const { setSearchOpen } = useStellarUi();
  const trigger = children as ReactElement<{ onClick?: MouseEventHandler<HTMLElement> }>;
  return cloneElement(trigger, {
    onClick: (event) => {
      trigger.props.onClick?.(event);
      if (event.defaultPrevented) return;
      event.currentTarget.focus({ preventScroll: true });
      setSearchOpen(true);
    },
  });
}

function SearchLoading() {
  const { searchOpen, setSearchOpen } = useStellarUi();
  useEffect(() => {
    if (!searchOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSearchOpen(false);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [searchOpen, setSearchOpen]);
  if (!searchOpen) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-3 z-50 mx-auto max-w-md rounded-xl border border-border bg-background px-4 py-3 text-sm text-secondary shadow-md sm:top-1/3">
      Loading Stellar search…
    </div>
  );
}

const SearchDialog = dynamic(
  () => import("./global-search-dialog").then(module => module.SearchCommandDialog),
  { loading: SearchLoading },
);

export function ExplorerSearchDialog() {
  const { searchOpen, setSearchOpen } = useStellarUi();
  const [requested, setRequested] = useState(false);
  // Keep the palette mounted after opening so Escape and reopen preserve its state.
  if (searchOpen && !requested) setRequested(true);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.matches("input, textarea") ||
          event.target.isContentEditable);
      if (
        (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !typing)
      ) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [setSearchOpen]);
  return requested ? <SearchDialog /> : null;
}
