"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveAnalyticsPreference, useAnalyticsPreference } from "@/lib/analytics-consent";

export function AnalyticsPreferences() {
  const preference = useAnalyticsPreference();
  const [editing, setEditing] = useState<boolean>();
  const trigger = useRef<HTMLButtonElement>(null);
  if (preference === null) return null;

  const open = editing ?? preference === "ask";
  const choose = (choice: "allow" | "decline") => {
    saveAnalyticsPreference(choice);
    if (editing) trigger.current?.focus({ preventScroll: true });
    setEditing(undefined);
  };

  return (
    <>
      <Button
        type="button"
        ref={trigger}
        variant="subtle-link"
        className="px-0"
        aria-expanded={open}
        aria-controls={open ? "analytics-choice" : undefined}
        onClick={() => setEditing(!open)}
      >
        Analytics preferences
      </Button>
      {open && (
        <section
          id="analytics-choice"
          aria-label="Google Analytics"
          onKeyDown={event => {
            if (event.key !== "Escape") return;
            setEditing(false);
            trigger.current?.focus();
          }}
          className="fixed inset-x-3 bottom-[calc(var(--explorer-mobile-tab-bar-inset)+0.75rem)] z-30 ml-auto max-h-[50dvh] max-w-sm overflow-y-auto rounded-2xl border border-split bg-widget-surface p-4 shadow-lg lg:right-5 lg:bottom-5"
        >
          <h2 className="text-sm font-semibold text-heading">
            {preference === "ask" ? "Allow Google Analytics?" : `Google Analytics is ${preference === "allow" ? "on" : "off"}`}
          </h2>
          <p className="mt-1 text-[0.8125rem] leading-5 text-secondary">
            Google uses session cookies to measure visits, actions and performance. It receives device information
            and public page URLs, including record IDs and filters. We exclude search text and disable advertising.
          </p>
          <p className="mt-2 text-xs text-secondary">
            We save your choice on this device for 180 days. Change it in Analytics preferences.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => choose("decline")}>Decline</Button>
            <Button type="button" variant="outline" onClick={() => choose("allow")}>Allow</Button>
          </div>
        </section>
      )}
    </>
  );
}
