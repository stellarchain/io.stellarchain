"use client";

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
import { federationAddress } from "@/lib/federation";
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
  // Names resolve through the StellarChain Directory: accounts and contracts whose label matches.
  const labelled = directory.index ? directorySearch(directory.index, query).filter(entry => entry.type === "account" || entry.type === "contract") : [];
  // A federation address is recognised by its shape only; nothing is asked of the domain.
  const federation = federationAddress(query);
  const explore = (entity: SearchReference) => {
    if (entity.kind !== "muxed-contract") personal.remember(query || entity.id, entity);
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
      onOpenChange={setSearchOpen}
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
          placeholder="Address, label, hash, ledger, asset, or pool:ID…"
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          {query ? (<>
            {ref && (
              <CommandGroup heading="Explore on Stellar mainnet">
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
            {!ref && !labelled.length && (
              <CommandEmpty>
                {federation ? (
                  <span data-slot="federation-notice" className="mx-auto block max-w-sm px-4 text-balance">
                    <span className="font-medium text-foreground">{federation.name}*{federation.domain}</span> is a federation address. The explorer does not resolve these yet, and makes no request to {federation.domain}. Search by the account&apos;s G… address instead.
                  </span>
                ) : (
                  "Enter a valid ledger number, transaction hash, Stellar address, asset code, or a directory label."
                )}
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
          <span className="ml-auto font-mono">Stellar Mainnet</span>
        </div>
      </Command>
    </CommandDialog>
  );
}
