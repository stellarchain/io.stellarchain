"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";

import { cloneElement, useEffect, useRef, useState, type MouseEventHandler, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Braces, Coins, Hash, Search, User } from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { useStellar } from "./stellar-provider";
import { Address, isAddress } from "./address";
import { useInvestigations } from "@/hooks/use-investigations";
import { useDirectory } from "@/hooks/use-directory";
import { directorySearch } from "@/lib/directory";
import { federationQuery } from "@/lib/federation";
import { useFederationLookup } from "@/hooks/use-federation-lookup";
import { FederationResult } from "./federation-result";
import { DirectoryMark } from "./directory-label";
import {
  classifySearch,
  entityHref,
  number,
  shorten,
  type SearchReference,
} from "@/lib/stellar-model";

export function GlobalSearch({ children }: { children: ReactElement }) {
  const { setSearchOpen } = useStellar();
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

export function ExplorerSearchDialog() {
  const { searchOpen, setSearchOpen, ledgers, transactions } = useStellar();
  const searchReturnTarget = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const personal = useInvestigations(), directory = useDirectory();
  const ref = classifySearch(query);
  const federation = federationQuery("name", query);
  const lookup = useFederationLookup();
  const federationState = federation && lookup.state?.query.q === federation.q ? lookup.state : undefined;
  const federationAccount = federationState?.phase === "settled" && federationState.evidence.outcome === "found"
    ? federationState.evidence.account_id : null;
  // Names resolve through the StellarChain Directory: accounts and contracts whose label matches.
  const labelled = directory.index && !federation ? directorySearch(directory.index, query).filter(entry => entry.type === "account" || entry.type === "contract") : [];
  const explore = (entity: SearchReference) => {
    if (!federation && entity.kind !== "muxed-contract") personal.remember(query || entity.id, entity);
    lookup.clear();
    setSearchOpen(false);
    setQuery("");
    router.push(entity.kind === "asset" && !entity.id.includes(":") && entity.id !== "XLM" ? `/search?q=${encodeURIComponent(entity.id)}` : entityHref(entity));
  };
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
  const icons = {
    ledger: Hash,
    transaction: ArrowRight,
    account: User,
    contract: Braces,
    "muxed-contract": Braces,
    asset: Coins,
    pool: Coins,
    claimable: Coins,
    operation: Search,
  };
  const Icon = ref ? icons[ref.kind] : Search;
  return (
    <CommandDialog
      open={searchOpen}
      onOpenChange={open => {
        if (!open) {
          lookup.clear();
          if (federation) setQuery("");
        }
        setSearchOpen(open);
      }}
      title="Search Stellar"
      description="Find ledgers, transactions, operations, accounts, contracts, assets, and claimable balances. Prefix a liquidity pool ID with pool:."
      showCloseButton
      // Phones pin the palette near the top so the on-screen keyboard never covers results.
      className="top-3 sm:top-1/3"
      onOpenAutoFocus={() => {
        // One controlled palette has several entry points, including shortcuts.
        searchReturnTarget.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }}
      onCloseAutoFocus={(event) => {
        const target = searchReturnTarget.current;
        searchReturnTarget.current = null;
        if (target?.isConnected) {
          event.preventDefault();
          target.focus({ preventScroll: true });
        }
      }}
    >
      <Command shouldFilter={false}>
        <CommandInput
          placeholder="Address, label, hash, ledger, asset, or federation name…"
          value={query}
          onValueChange={value => {
            lookup.clear();
            setQuery(value);
          }}
        />
        <CommandList>
          {query ? (<>
            {ref && (
              <CommandGroup heading={`Explore on Stellar ${EXPLORER_NETWORK.id}`}>
                <CommandItem value={query} onSelect={() => explore(ref)}>
                  <Icon />
                  {isAddress(ref.id) ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      {ref.kind === "muxed-contract" ? "Muxed contract:" : ref.kind === "contract" ? "Contract:" : "Account:"}
                      <Address id={ref.id} link={false} />
                    </span>
                  ) : (
                    <span className="min-w-0 truncate" title={ref.id}>
                      {ref.kind === "ledger"
                        ? `Ledger #${number(Number(ref.id))}`
                        : `${ref.kind.charAt(0).toUpperCase() + ref.kind.slice(1)}: ${shorten(ref.id, 16)}`}
                    </span>
                  )}
                  <CommandShortcut>↵</CommandShortcut>
                </CommandItem>
              </CommandGroup>
            )}
            {!!labelled.length && (
              <CommandGroup heading="StellarChain Directory">
                {labelled.map(entry => (
                  <CommandItem key={entry.id} value={entry.id} onSelect={() => explore({ kind: entry.type === "contract" ? "contract" : "account", id: entry.id })}>
                    {entry.type === "contract" ? <Braces /> : <User />}
                    <span className="flex min-w-0 flex-1 items-center gap-1.5" title={entry.id}>
                      <span className="truncate">{entry.label}</span>
                      <DirectoryMark entry={entry} />
                      <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{shorten(entry.id, 4)}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {federation && (
              <CommandGroup heading="Federation" data-slot="federation-notice">
                <CommandItem value="resolve-federation" disabled={federationState?.phase === "loading"} onSelect={() => void lookup.resolve(federation)}>
                  <Search />
                  <span className="min-w-0 break-all">Resolve <bdi className="font-mono">{federation.q}</bdi></span>
                </CommandItem>
                <div className="px-2 py-1 text-xs text-secondary">
                  {federationState
                    ? <FederationResult state={federationState} />
                    : <p>Lookup uses Orion and the address&apos;s federation service.</p>}
                </div>
                {federationAccount && (
                  <CommandItem value="open-federation-account" onSelect={() => explore({ kind: "account", id: federationAccount })}>
                    <User />
                    <span>Open account</span>
                    <Address id={federationAccount} link={false} label={false} />
                  </CommandItem>
                )}
              </CommandGroup>
            )}
            {!ref && !labelled.length && !federation && (
              <CommandEmpty>
                Enter a valid ledger number, transaction hash, Stellar address, asset code, directory label, or federation name.
              </CommandEmpty>
            )}
          </>) : (
            <>
              {!!personal.recent.length && <CommandGroup heading="Recent investigations">{personal.recent.map(item=><CommandItem key={`${item.ref.kind}:${item.ref.id}`} onSelect={()=>explore(item.ref)}><Search/>{isAddress(item.ref.id) ? <span className="inline-flex min-w-0 items-center gap-1.5">{item.ref.kind} ·<Address id={item.ref.id} link={false} /></span> : <span className="min-w-0 truncate" title={item.query}>{item.ref.kind} · {shorten(item.query,18)}</span>}</CommandItem>)}</CommandGroup>}
              <CommandGroup heading="Explore the network">
                {!!ledgers[0] && (
                  <CommandItem
                    onSelect={() =>
                      explore({
                        kind: "ledger",
                        id: String(ledgers[0].sequence),
                      })
                    }
                  >
                    <Hash />
                    <span className="min-w-0 truncate">Latest ledger #{number(ledgers[0].sequence)}</span>
                  </CommandItem>
                )}
                {!!transactions[0] && (
                  <CommandItem
                    onSelect={() =>
                      explore({ kind: "transaction", id: transactions[0].hash })
                    }
                  >
                    <ArrowRight />
                    <span className="flex min-w-0 items-baseline gap-1.5" title={transactions[0].hash}>
                      <span className="shrink-0">Latest transaction</span>
                      <span className="truncate font-mono text-xs">{shorten(transactions[0].hash, 4)}</span>
                    </span>
                  </CommandItem>
                )}
                <CommandItem
                  onSelect={() => explore({ kind: "asset", id: "XLM" })}
                >
                  <Coins />
                  <span>Stellar Lumens · XLM</span>
                </CommandItem>
              </CommandGroup>
            </>
          )}
        </CommandList>
        {/* Keyboard grammar of the palette; decorative, the list itself is the control. */}
        <div aria-hidden="true" className="hidden items-center gap-4 border-t border-hairline px-3 pt-2.5 pb-1 text-[0.6875rem] text-muted-foreground sm:flex">
          {[["↵", "Open"], ["↑↓", "Navigate"], ["esc", "Close"]].map(([key, label]) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-foreground/[0.06] px-1 font-mono shadow-[inset_0_0_0_1px_var(--hairline)]">{key}</kbd>
              {label}
            </span>
          ))}
          <span className="ml-auto font-mono">Stellar {EXPLORER_NETWORK.label}</span>
        </div>
      </Command>
    </CommandDialog>
  );
}
