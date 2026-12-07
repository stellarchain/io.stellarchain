"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Checkmark16Regular, ChevronDown16Regular } from "@fluentui/react-icons";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import {
  REFERENCE_CURRENCIES, REFERENCE_NAMES, XLM_UNIT, parseConverterUnit, sameUnit, unitCode, unitIssuer, unitParam,
  type ConverterUnit,
} from "@/lib/converter";
import { shortIssuer } from "@/lib/explorer-discovery";
import { NOTABLE_ASSETS } from "@/lib/explorer-discovery";
import { assetDirectoryPath, parseIssuedAssetCollectionPage } from "@/lib/issued-asset-collection-read";
import { IS_MAINNET, ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { issuedAssetLookupPath, parseIssuedAssetLookup } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { AssetIcon } from "./asset-icon";

/** A unit as it is listed. An issued asset's issuer comes from the unit itself, never from this text. */
interface Choice { unit: ConverterUnit; code: string; name: string; domain?: string }

const GLYPHS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", BTC: "₿" };
const REFERENCE: Choice[] = IS_MAINNET
  ? REFERENCE_CURRENCIES.map((code) => ({ unit: { kind: "reference", code }, code, name: REFERENCE_NAMES[code] }))
  : [];
const STELLAR: Choice[] = [
  { unit: XLM_UNIT, code: "XLM", name: "Stellar Lumens" },
  ...(IS_MAINNET ? NOTABLE_ASSETS.map(([code, name, issuer]) => ({
    unit: { kind: "asset", id: `${code}:${issuer}` } as ConverterUnit, code, name,
  })) : []),
];
const KNOWN = [...REFERENCE, ...STELLAR];

/** A unit the converter lists by name: a currency, XLM or a notable asset. */
export const knownChoice = (unit: ConverterUnit) => KNOWN.find((choice) => sameUnit(choice.unit, unit));

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

/** The name and home domain an issuer publishes, read once per asset. */
export function useUnitLabel(unit: ConverterUnit): Choice {
  const known = knownChoice(unit);
  const id = !known && unit.kind === "asset" ? unit.id : null;
  const path = id ? issuedAssetLookupPath(id) : null;
  // Keyed by the identifier, not the unit object, which is new on every render.
  const loader = useCallback((fresh: boolean) => cachedRead(path!, fresh, (raw) => parseIssuedAssetLookup(raw, id!)), [path, id]);
  const record = useExplorerQuery(path, loader, { refreshInterval: 600000 }).data;
  if (known) return known;
  return { unit, code: unitCode(unit), name: text(record?.name) ?? text(record?.home_domain) ?? "Stellar asset" };
}

/**
 * The issuer that completes an issued asset's identity: shortened on screen,
 * whole in its title. A code alone is not an asset, so this accompanies the
 * code wherever a unit is offered or shown as chosen. XLM and currencies have none.
 */
export function UnitIssuer({ unit, className }: { unit: ConverterUnit; className?: string }) {
  const issuer = unitIssuer(unit);
  return issuer ? <span title={issuer} data-slot="unit-issuer" className={cn("font-mono", className)}>{shortIssuer(issuer)}</span> : null;
}

export function UnitGlyph({ unit, className }: { unit: ConverterUnit; className?: string }) {
  if (unit.kind === "asset") return <AssetIcon asset={unit.id} className={cn("size-6", className)} />;
  return (
    <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full bg-fill-secondary text-[13px] font-semibold text-heading", className)}>
      {GLYPHS[unit.code]}
    </span>
  );
}

const matches = (choice: Choice, query: string) => {
  const q = query.trim().toLowerCase();
  return !q || choice.code.toLowerCase().includes(q) || choice.name.toLowerCase().includes(q) || unitParam(choice.unit).toLowerCase() === q;
};

/** Live asset search after a pause in typing, for any asset on the network. */
function useAssetSearch(query: string) {
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  let path: string | null = null;
  if (settled.length >= 2 && !parseConverterUnit(settled)) {
    try {
      path = assetDirectoryPath(settled, "trusted_accounts", "desc");
    } catch {
      path = null;
    }
  }
  const loader = useCallback(
    (fresh: boolean) => cachedRead(path!, fresh, (raw) => parseIssuedAssetCollectionPage(raw, new URL(path!, ORION_ORIGIN))),
    [path],
  );
  const read = useExplorerQuery(path, loader, { refreshInterval: 600000 });
  const results: Choice[] = (read.data?._embedded.records ?? []).slice(0, 12).map((row) => ({
    unit: { kind: "asset", id: `${row.asset_code}:${row.asset_issuer}` },
    code: row.asset_code,
    name: text(row.name) ?? "Stellar asset",
    // The home domain is the issuer's own claim, so it accompanies the issuer and never replaces it.
    domain: text(row.home_domain),
  }));
  return { results, searching: !!path && read.loading, failed: !!read.error && !read.data, pending: query.trim() !== settled };
}

/** One side of the conversion: a button that opens a searchable list of units. */
export function ConverterUnitPicker({ id, label, value, onChange }: { id: string; label: string; value: ConverterUnit; onChange: (unit: ConverterUnit) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const current = useUnitLabel(value);
  const issuer = unitIssuer(value);
  const exact = parseConverterUnit(query.trim());
  const search = useAssetSearch(open ? query : "");
  const reference = REFERENCE.filter((choice) => matches(choice, query));
  const stellar = STELLAR.filter((choice) => matches(choice, query));
  const listed = new Set([...reference, ...stellar].map((choice) => unitParam(choice.unit)));
  const found = search.results.filter((choice) => !listed.has(unitParam(choice.unit)));
  const exactChoice = exact && !KNOWN.some((choice) => sameUnit(choice.unit, exact))
    ? { unit: exact, code: unitCode(exact), name: "Asset by issuer" }
    : null;
  const close = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };
  const choose = (unit: ConverterUnit) => {
    onChange(unit);
    close(false);
  };
  const item = (choice: Choice) => (
    <CommandItem key={unitParam(choice.unit)} value={unitParam(choice.unit)} onSelect={() => choose(choice.unit)} className="gap-2.5 py-2">
      <span aria-hidden className="flex shrink-0"><UnitGlyph unit={choice.unit} className="size-6" /></span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="font-medium text-heading">{choice.code}</span>
          <span className="truncate text-xs text-secondary">{choice.name}</span>
        </span>
        {unitIssuer(choice.unit) && (
          <span className="truncate text-[11px] text-tertiary">
            <UnitIssuer unit={choice.unit} />
            {choice.domain && ` · ${choice.domain}`}
          </span>
        )}
      </span>
      {sameUnit(choice.unit, value) && <Checkmark16Regular aria-hidden className="text-ios-blue" />}
    </CommandItem>
  );
  const nothing = !reference.length && !stellar.length && !found.length && !exactChoice;
  // A dialog, as the header search and the analytics series picker use: the
  // shell already ships it, where a popover added 6.8 KB to every page's bundles.
  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        // The name starts with the visible label and contains the visible text.
        aria-label={`${label} ${current.code} ${current.name}${issuer ? `, issuer ${shortIssuer(issuer)}` : ""}`}
        data-slot="converter-unit"
        className="flex h-12 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-xl bg-fill-tertiary pr-3 pl-2.5 text-left outline-none transition-colors duration-mid hover:bg-fill-secondary focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-fill-secondary"
      >
        <span aria-hidden className="flex shrink-0"><UnitGlyph unit={value} className="size-7" /></span>
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-[15px] font-semibold text-heading">{current.code}</span>{" "}
          {/* The issuer leads so that a narrow button shortens the name, not the identity. */}
          <span className={cn("truncate text-[11px] text-tertiary", !issuer && "max-sm:hidden")}>
            <UnitIssuer unit={value} />
            <span className="max-sm:hidden">{issuer && " · "}{current.name}</span>
          </span>
        </span>
        <ChevronDown16Regular aria-hidden className="shrink-0 text-tertiary" />
      </button>
      <CommandDialog
        open={open}
        onOpenChange={close}
        title={`Choose the ${label.toLowerCase()} currency`}
        description="Search currencies, Stellar assets by code or name, or paste CODE:ISSUER."
        showCloseButton
        // Radix returns focus to a DialogTrigger; this dialog is opened by its own button.
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      >
        {/* cmdk names its input after the command's label. */}
        <Command shouldFilter={false} label={`Search ${label.toLowerCase()} currencies and assets`}>
          <CommandInput value={query} onValueChange={setQuery} placeholder="Currency, asset code or CODE:ISSUER" />
          <CommandList className="max-h-[min(24rem,60dvh)]">
            {nothing && (
              <CommandEmpty>
                {search.pending || search.searching ? "Searching assets…" : search.failed ? "Asset search is unavailable. Paste CODE:ISSUER instead." : "No currency or asset matches."}
              </CommandEmpty>
            )}
            {exactChoice && <CommandGroup heading="Exact asset">{item(exactChoice)}</CommandGroup>}
            {reference.length > 0 && <CommandGroup heading="Currencies">{reference.map(item)}</CommandGroup>}
            {stellar.length > 0 && <CommandGroup heading="Stellar assets">{stellar.map(item)}</CommandGroup>}
            {found.length > 0 && <CommandGroup heading="More assets">{found.map(item)}</CommandGroup>}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
