"use client";

import { Checkmark12Filled, CheckmarkCircle16Filled, ShieldCheckmark20Filled, ShieldError20Filled, ShieldQuestion20Filled, Star20Filled, Subtract12Filled } from "@fluentui/react-icons";
import Link from "next/link";
import type { ReactNode } from "react";
import { Address } from "@/components/explorer/address";
import { AssetIdentityButton } from "@/components/explorer/asset-identity-dialog";
import type { AssetIdentity } from "@/lib/asset-identity";
import type { ChainAsset } from "@/lib/explorer-discovery";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Tooltip } from "@/widgets/stellar/_controls";
import { Field } from "./_assets-parts";

const CONTROLS = [
  { key: "auth_required", label: "Approval required", short: "Approval", help: "The issuer must approve trustlines before they can receive this asset." },
  { key: "auth_revocable", label: "Revocable", short: "Revocable", help: "The issuer can revoke an account’s authorization to use this asset." },
  { key: "auth_clawback_enabled", label: "Clawback", short: "Clawback", help: "The issuer can claw back balances on eligible trustlines." },
  { key: "auth_immutable", label: "Immutable", short: "Immutable", help: "The issuer can no longer change its authorization flags." },
] as const;

/** One line of the wide layout's list: a state mark, a term and its explanation. */
function Rule({ on, term, children }: { on?: boolean; term: string; children: ReactNode }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 items-center gap-2 border-t-[0.5px] border-split py-[5px] first:border-t-0">
      <dt className="flex w-[148px] shrink-0 items-center gap-1.5 text-[12px] font-medium text-heading @max-[340px]:w-[128px]">
        {on !== undefined && (
          <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded-full", on ? "bg-ios-orange/20 text-ios-orange" : "bg-fill-tertiary text-tertiary")}>
            {on ? <Checkmark12Filled /> : <Subtract12Filled />}
          </span>
        )}
        <span className="truncate">{term}</span>
        {on !== undefined && <span className="sr-only">{on ? "set" : "not set"}</span>}
      </dt>
      {/* In the tall phone cell the explanation has two lines to itself; elsewhere it is one. */}
      <dd className="min-w-0 flex-1 truncate text-[11px] leading-[15px] text-tertiary @max-[340px]:line-clamp-2 @max-[340px]:whitespace-normal">{children}</dd>
    </div>
  );
}

/**
 * Stellar · medium. Who stands behind an asset: the issuer identity check, the
 * issuer, home domain and token contract, the ledger the figures were observed
 * at, and the issuer's controls as tags that say whether each is set (hover a
 * tag for what it allows). Given a whole row, the controls open into a list
 * with their explanations.
 */
export function AssetAboutWidget({
  index,
  className,
  id,
  code,
  issuer,
  identity,
  asset,
  ledger,
  protocol,
  loading,
}: {
  index?: number;
  className?: string;
  /** `CODE:ISSUER`, or `XLM`. */
  id: string;
  code: string;
  issuer?: string;
  identity: AssetIdentity;
  /** The asset's record; absent for XLM and while loading. */
  asset?: ChainAsset;
  /** The ledger the figures were observed at. */
  ledger?: number;
  /** The protocol version of that ledger, for XLM. */
  protocol?: number;
  loading: boolean;
}) {
  const native = !issuer;
  const status = native
    ? { icon: <Star20Filled />, tint: "var(--ios-yellow)", text: "Native asset · no issuer" }
    : identity.status === "confirmed"
      ? { icon: <ShieldCheckmark20Filled />, tint: "var(--ios-green)", text: "Issuer checked · matches a published address" }
      : identity.status === "different_issuer"
        ? { icon: <ShieldError20Filled />, tint: "var(--ios-red)", text: "Different issuer · not the reviewed asset" }
        : { icon: <ShieldQuestion20Filled />, tint: "var(--ios-orange)", text: "Issuer not reviewed" };
  const flags = asset?.flags;
  const rules = (
    <>
      <p className="mb-1 text-[11px] leading-[14px] text-tertiary">{native ? "What native means" : "Issuer controls"}</p>
      {native ? (
        <dl className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Rule term="No issuer">Lumens are created by the protocol, not issued by an account.</Rule>
          <Rule term="No trustline">Every account can hold XLM without opting in.</Rule>
          <Rule term="Pays for the ledger">Fees and entry reserves are paid in XLM.</Rule>
        </dl>
      ) : flags ? (
        <dl className="flex min-h-0 min-w-0 flex-1 flex-col">
          {CONTROLS.map((control) => (
            <Rule key={control.key} on={flags[control.key]} term={control.label}>
              {control.help}
            </Rule>
          ))}
        </dl>
      ) : (
        <p className="text-[11px] text-tertiary">{loading ? "Loading issuer controls…" : "Issuer controls are not reported for this asset."}</p>
      )}
    </>
  );
  return (
    <Widget size="medium" index={index} className={className} label={`About ${code}`}>
      {/* Its own container: tags in a two-cell widget, the list under the fields on a phone, and two halves when the widget takes a whole row. */}
      <div className="@container flex min-h-0 flex-1 flex-col">
        <WidgetHeader icon={status.icon} tint={status.tint} title={`About ${code}`} subtitle={status.text} extra={issuer ? <AssetIdentityButton row={{ id, code, issuer, identity }} /> : undefined} />
        <div className="mt-2.5 flex min-h-0 flex-1 gap-8">
          <div className="flex min-w-0 flex-1 flex-col">
            <dl className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-1.5">
              {native ? (
                <>
                  <Field label="Issuer">
                    <span className="truncate">None: XLM is native</span>
                  </Field>
                  <Field label="Trustline">
                    <span className="truncate">Not required</span>
                  </Field>
                </>
              ) : (
                <>
                  <Field label="Issuer account">
                    <Address id={issuer} copy />
                  </Field>
                  <Field label="Home domain">
                    <span className="truncate">{asset?.home_domain || (loading ? "…" : "None declared")}</span>
                    {asset?.toml_verified && (
                      <span className="ml-1 inline-flex shrink-0 text-ios-green" title="Issuer metadata found">
                        <CheckmarkCircle16Filled aria-hidden />
                        <span className="sr-only">Issuer metadata found</span>
                      </span>
                    )}
                  </Field>
                  {asset?.contract_id && (
                    <Field label="Token contract">
                      <Address id={asset.contract_id} copy />
                    </Field>
                  )}
                </>
              )}
              <Field label="Observed ledger">
                {ledger ? (
                  <Link href={`/ledgers/${ledger}`} prefetch={false} className="inline-flex min-h-6 items-center rounded-sm font-mono text-[12px] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                    #{number(ledger)}
                  </Link>
                ) : (
                  <span className="text-tertiary">{loading ? "…" : "Not reported"}</span>
                )}
              </Field>
              {native && protocol !== undefined && (
                <Field label="Protocol">
                  <span className="tabular">Version {protocol}</span>
                </Field>
              )}
            </dl>
            {/* One row of cells: the controls as tags. */}
            <div className="mt-auto hidden min-w-0 items-center gap-1 overflow-hidden @min-[340px]:@max-[700px]:flex">
              {native ? (
                <span className="truncate text-[11px] text-tertiary">XLM has no issuing account or trustline requirement.</span>
              ) : flags ? (
                CONTROLS.map((control) => {
                  const on = flags[control.key];
                  return (
                    <Tooltip key={control.key} title={`${control.help} ${on ? "Set" : "Not set"} for this asset.`}>
                      <span
                        tabIndex={0}
                        className={cn(
                          "inline-flex h-6 shrink-0 cursor-help items-center gap-1 rounded-full px-2 text-[11px] font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ios-blue",
                          on ? "bg-ios-orange/15 text-ios-orange" : "bg-fill-tertiary text-tertiary",
                        )}
                      >
                        {on ? <Checkmark12Filled /> : <Subtract12Filled />}
                        {control.short}
                        <span className="sr-only">{on ? "set" : "not set"}</span>
                      </span>
                    </Tooltip>
                  );
                })
              ) : (
                <span className="truncate text-[11px] text-tertiary">{loading ? "Loading issuer controls…" : "Issuer controls are not reported for this asset."}</span>
              )}
            </div>
            {/* A phone gives an issued asset's widget two rows: the list fits under the fields. */}
            <div className={cn("mt-3 min-h-0 min-w-0 flex-1 flex-col", native ? "hidden" : "flex @min-[340px]:hidden")}>{rules}</div>
          </div>
          <div className="hidden min-w-0 flex-1 flex-col border-l-[0.5px] border-split pl-8 @min-[700px]:flex">
            {rules}
          </div>
        </div>
      </div>
    </Widget>
  );
}
