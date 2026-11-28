"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Code20Filled, CoinMultiple20Filled, Person20Filled, Server20Filled } from "@fluentui/react-icons";
import type { DirectoryKind } from "@/lib/directory";
import { cn } from "@/registry/antuikit/lib/utils";

/** How each kind of directory record is named, drawn and tinted. */
export const DIRECTORY_KIND: Record<DirectoryKind, { name: string; plural: string; icon: ReactNode; tint: string }> = {
  account: { name: "Account", plural: "Accounts", icon: <Person20Filled />, tint: "var(--ios-teal)" },
  contract: { name: "Contract", plural: "Contracts", icon: <Code20Filled />, tint: "var(--ios-purple)" },
  asset: { name: "Asset", plural: "Assets", icon: <CoinMultiple20Filled />, tint: "var(--ios-green)" },
  validator: { name: "Validator", plural: "Validators", icon: <Server20Filled />, tint: "var(--ios-orange)" },
};

/** The round kind chip of a directory record, at row scale. */
export function DirectoryKindGlyph({ kind, className }: { kind: DirectoryKind; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full text-white [&_svg]:size-3.5", className)} style={{ background: `color-mix(in oklab, ${DIRECTORY_KIND[kind].tint}, black 18%)` }}>
      {DIRECTORY_KIND[kind].icon}
    </span>
  );
}

/** The directory page with a filter applied, as a link target. */
export const directoryHref = (filter: Record<string, string> = {}) => {
  const query = new URLSearchParams(filter).toString();
  return "/directory" + (query ? "?" + query : "");
};

/** A widget's own link into the directory browser. */
export function DirectoryLink({ filter, title, className, children }: { filter: Record<string, string>; title?: string; className?: string; children: ReactNode }) {
  return (
    <Link href={directoryHref(filter)} prefetch={false} scroll={false} title={title} className={cn("rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue", className)}>
      {children}
    </Link>
  );
}

/** A snapshot time as a fixed UTC reading; the same text on every clock. */
export function snapshotTime(iso: string) {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) return "an unknown time";
  return time.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
}

/** The square monogram a sample identity wears where a logo would be. */
export function SampleLogo({ monogram, tint = "var(--ios-indigo)", className }: { monogram: string; tint?: string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-[10px] text-[13px] font-semibold tracking-tight text-white", className)} style={{ background: `color-mix(in oklab, ${tint}, black 12%)` }}>
      {monogram}
    </span>
  );
}

/** A quiet chip for a category or a tag. */
export function IdentityChip({ strong = false, children }: { strong?: boolean; children: ReactNode }) {
  return <span className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium whitespace-nowrap", strong ? "bg-ios-indigo/15 font-semibold text-ios-indigo" : "bg-fill-tertiary text-secondary")}>{children}</span>;
}
