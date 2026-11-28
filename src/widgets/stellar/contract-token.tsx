"use client";

import { CoinStack20Filled } from "@fluentui/react-icons";
import { SEP41_FUNCTIONS, tokenAssetHref, type ContractToken, type TokenInterface } from "@/lib/contract-token";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, OpenLink, StatusPill, UNIT } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const MISSING = "Not provided by the source";

function Fact({ label, value, title, className }: { label: string; value: string | null; title?: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="truncate text-tertiary">{label}</dt>
      <dd className="truncate font-semibold text-heading tabular" title={value === null ? MISSING : (title ?? value)}>
        {value ?? "—"}
      </dd>
    </div>
  );
}

/**
 * Stellar · medium. The contract as a token: its symbol and name, decimals,
 * supply and holders as far as the source reports them, and how much of the
 * SEP-41 interface it exposes. A Stellar Asset Contract links to the classic
 * asset it wraps. An interface says what a contract offers, not how it behaves.
 */
export function ContractTokenWidget({ index, token, exposed, kind }: { index?: number; token: ContractToken | null; exposed: TokenInterface; kind: "sac" | "sep41" }) {
  const symbol = token?.symbol ?? token?.asset?.code ?? null;
  const matched = exposed.matched.length,
    all = SEP41_FUNCTIONS.length;
  return (
    <Widget size="medium" index={index} label="Token">
      <WidgetHeader
        icon={<CoinStack20Filled />}
        tint="var(--ios-teal)"
        title="Token"
        subtitle={kind === "sac" ? "Stellar Asset Contract" : exposed.complete ? "Exposes the SEP-41 token interface" : "Token record from the source"}
        extra={
          <div className="flex shrink-0 items-center gap-1.5">
            <StatusPill tone={kind === "sac" || exposed.complete ? "green" : "neutral"} className={TIGHT_HIDE}>
              {kind === "sac" ? "Built in" : `${matched} of ${all} functions`}
            </StatusPill>
            {token?.asset && <OpenLink href={tokenAssetHref(token.asset)} label={`Open asset ${token.asset.code}`} />}
          </div>
        }
      />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-2">
        <span className={cn(HERO, "max-w-[60%] truncate")}>{symbol ?? "—"}</span>
        <span className={cn(UNIT, "min-w-0 truncate")}>{token?.name ?? (symbol ? "" : "Name and symbol not provided")}</span>
      </div>
      <p className={cn(META, TIGHT_HIDE)}>{token?.asOfLedger ? `Reported as of ledger #${number(token.asOfLedger)}` : kind === "sac" ? "Wraps a classic Stellar asset" : "From the contract's interface"}</p>
      {/* One mark per SEP-41 function: filled when the contract exposes it. */}
      <div className={cn("mt-auto flex items-center gap-2", TIGHT_HIDE)}>
        <div className="flex min-w-0 flex-1 gap-[3px]" role="img" aria-label={`${matched} of ${all} SEP-41 functions exposed`}>
          {SEP41_FUNCTIONS.map((name) => (
            <span key={name} title={name} className={cn("h-1.5 min-w-0 flex-1 rounded-full", exposed.matched.includes(name) ? "bg-ios-teal" : "bg-fill-secondary")} />
          ))}
        </div>
        <span className="shrink-0 text-[10px] text-tertiary tabular">
          {matched}/{all} SEP-41
        </span>
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-3 border-t-[0.5px] border-split pt-2 text-[11px] leading-tight @max-[340px]:mt-auto">
        <Fact label="Decimals" value={token?.decimals === null || token?.decimals === undefined ? null : String(token.decimals)} />
        <Fact label="Supply" value={token?.totalSupply ?? null} />
        <Fact label="Holders" value={token?.holders === null || token?.holders === undefined ? null : number(token.holders)} />
      </dl>
    </Widget>
  );
}
