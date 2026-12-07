"use client";
import Link from "next/link";
import { useDirectory } from "@/hooks/use-directory";
import { useInvestigations } from "@/hooks/use-investigations";
import { directoryDescription } from "@/lib/directory";
import {
  decodeClaimableBalanceStrKey,
  decodeLiquidityPoolStrKey,
  entityHref,
  muxedContractRef,
  shorten,
} from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { AccountIdenticon } from "./account-identicon";
import { CopyButton } from "./entity-controls";
import { DirectoryMark } from "./directory-label";

/** Accounts, contracts, their muxed addresses, pools and claimable balances. */
export function isAddress(value: string) {
  return /^(?:[GMCL][A-Z2-7]{55,}|B[A-Z2-7]{57})$/.test(value) || muxedContractRef(value) !== null;
}

export function addressHref(id: string) {
  if (id.startsWith("W")) {
    const ref = muxedContractRef(id);
    return ref ? entityHref(ref) : null;
  }
  if (id.startsWith("C")) return "/contracts/" + id;
  if (id.startsWith("L")) {
    const poolHex = decodeLiquidityPoolStrKey(id);
    if (poolHex) return "/liquidity-pools/" + poolHex;
  }
  if (id.startsWith("B")) {
    const cbHex = decodeClaimableBalanceStrKey(id);
    if (cbHex) return "/claimable-balances/" + cbHex;
  }
  return "/accounts/" + id;
}

function addressLabelKey(id: string) {
  if (id.startsWith("C")) return "contract:" + id;
  if (id.startsWith("W")) return "muxed-contract:" + id;
  if (id.startsWith("L")) {
    const poolHex = decodeLiquidityPoolStrKey(id);
    if (poolHex) return "pool:" + poolHex;
  }
  if (id.startsWith("B")) {
    const cbHex = decodeClaimableBalanceStrKey(id);
    if (cbHex) return "claimable:" + cbHex;
  }
  return "account:" + id;
}

/**
 * The one way an account or contract address is shown: identicon, monospace,
 * text-xs, first and last characters, full address on hover, linked to its
 * page. A label replaces the text, in the text face: the user's own saved label
 * first, else the StellarChain Directory's, marked when verified.
 * `inline` is the same address as a word in a sentence.
 */
export function Address({
  id,
  chars = 4,
  full = false,
  link = true,
  copy = false,
  label: showLabel = true,
  inline = false,
  slot,
  className,
}: {
  id: string;
  /** Characters kept at each end when shortened. */
  chars?: number;
  /** Show the whole address (page titles, signer lists). */
  full?: boolean;
  link?: boolean;
  copy?: boolean;
  /** Use the user's saved label, or else the directory label, when there is one. */
  label?: boolean;
  /** Flow as text: no identicon, the sentence's own size and weight, wrapping and truncating with its line. */
  inline?: boolean;
  /** data-slot for the link itself (tests and row layouts target it). */
  slot?: string;
  className?: string;
}) {
  const personal = useInvestigations(), directory = useDirectory();
  const saved = showLabel
    ? personal.labels[addressLabelKey(id)]
    : undefined;
  const listed = showLabel && !saved ? directory.index?.addresses.get(id) : undefined;
  const text = saved || listed?.label || (full ? id : shorten(id, chars));
  const title = saved ? `${saved} · personal label · ${id}` : listed ? `${directoryDescription(listed)} ${id}` : id;
  const href = link ? addressHref(id) : null;
  if (inline) {
    const word = (
      <>
        <span className={saved || listed ? "font-sans" : "font-mono"}>{text}</span>
        {listed && <DirectoryMark entry={listed} className="ml-[0.25em] inline size-[0.75em] align-[-0.05em]" />}
      </>
    );
    return href ? (
      <Link href={href} prefetch={false} title={title} data-slot={slot ?? "address"} className={cn("rounded-sm outline-none hover:underline focus-visible:underline", className)}>
        {word}
      </Link>
    ) : (
      <span title={title} data-slot={slot ?? "address"} className={className}>{word}</span>
    );
  }
  const body = (
    <>
      <AccountIdenticon id={id} size="xs" />
      <span
        className={cn(
          // Monospace is for the raw address; a name reads in the text face, as it does in titles and tables.
          "text-xs",
          // Explicit, because some slots (a hero's identifier line) set monospace around it.
          saved || listed ? "font-sans" : "font-mono",
          full && !saved && !listed ? "break-all" : "truncate",
        )}
      >
        {text}
      </span>
      {listed && <DirectoryMark entry={listed} />}
    </>
  );
  const base =
    "inline-flex max-w-full min-w-0 items-center gap-1.5 align-middle";
  return (
    <span className={cn(base, "relative z-10", className)} data-slot="address">
      {href ? (
        <Link
          href={href}
          prefetch={false}
          title={title}
          data-slot={slot}
          className="inline-flex min-h-6 min-w-0 items-center gap-1.5 rounded-sm outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {body}
        </Link>
      ) : (
        <span className="inline-flex min-w-0 items-center gap-1.5" title={title}>
          {body}
        </span>
      )}
      {copy && <CopyButton value={id} label="Copy address" iconOnly />}
    </span>
  );
}
