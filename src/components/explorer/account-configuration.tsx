"use client";
import Link from "next/link";
import {
  Checkmark16Regular,
  Globe16Regular,
  Key16Regular,
  ShieldError16Regular,
} from "@fluentui/react-icons";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { accountFlagState, accountSponsorshipLabel, accountThreshold } from "@/lib/account-detail-read";
import type { AccountRecord } from "@/lib/entity-breakdown";
import { number, shorten } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { Address } from "./address";
import { CopyButton } from "./entity-controls";
import { AccountControlWidget } from "@/widgets/stellar/account-control";
import { AccountFlagsWidget } from "@/widgets/stellar/account-flags";
import { AccountSignersWidget } from "@/widgets/stellar/account-signers";
import { AccountThresholdWidget } from "@/widgets/stellar/account-threshold";

const LEVELS = [
  {
    key: "low_threshold",
    label: "Low",
    controls: "Allow trust, bump sequence, claim balances",
  },
  {
    key: "med_threshold",
    label: "Medium",
    controls: "Payments, offers, trustlines and most operations",
  },
  {
    key: "high_threshold",
    label: "High",
    controls: "Signers, thresholds, flags and account merge",
  },
] as const;

const FLAGS = [
  {
    key: "auth_required",
    short: "Required",
    label: "Authorization required",
    on: "Holders need approval before they can hold this account's assets.",
    off: "Anyone can open a trustline to this account's assets.",
  },
  {
    key: "auth_revocable",
    short: "Revocable",
    restrictive: true,
    label: "Authorization revocable",
    on: "The issuer can freeze holders of its assets.",
    off: "The issuer cannot freeze holders once authorized.",
  },
  {
    key: "auth_immutable",
    short: "Immutable",
    label: "Authorization immutable",
    on: "These flags can never change, and the account can never merge.",
    off: "The issuer can still change these flags.",
  },
  {
    key: "auth_clawback_enabled",
    short: "Clawback",
    restrictive: true,
    label: "Clawback enabled",
    on: "The issuer can claw back its assets from holders.",
    off: "The issuer cannot claw back its assets.",
  },
] as const;

const SIGNER_TYPES: Record<string, string> = {
  ed25519_public_key: "Account key",
  preauth_tx: "Pre-authorized tx",
  sha256_hash: "Hash(x)",
  ed25519_signed_payload: "Signed payload",
};

/** Configuration tab: who can sign, how much weight each action needs, and issuer controls. */
export function AccountConfiguration({ account: a }: { account: AccountRecord }) {
  const signers = [...a.signers].sort((x, y) => y.weight - x.weight);
  const total = signers.reduce((sum, s) => sum + s.weight, 0);
  const master = signers.find((s) => s.key === a.account_id);
  const masterWeight = master?.weight ?? 0;
  // A threshold the response did not carry is unknown, not zero.
  const high = accountThreshold(a.thresholds, "high_threshold");
  return (
    <div className="explorer-page min-w-0">
      {/* Control as a board: who can act, what each class of action needs, and the heaviest keys. */}
      <div className="shelf-grid">
        <div className="bento">
          <AccountControlWidget index={0} active={signers.filter((s) => s.weight > 0).length} total={total} high={high} masterAlone={high !== null && masterWeight >= high} />
          <section aria-label="Signing thresholds" className="contents">
            {LEVELS.map((level, i) => {
              const need = accountThreshold(a.thresholds, level.key);
              return (
                <AccountThresholdWidget
                  key={level.key}
                  index={i + 1}
                  level={level.label}
                  controls={level.controls}
                  need={need}
                  total={total}
                  solo={need === null ? 0 : signers.filter((s) => s.weight > 0 && s.weight >= need).length}
                  tint={["var(--ios-teal)", "var(--ios-blue)", "var(--ios-indigo)"][i]}
                />
              );
            })}
          </section>
          <AccountSignersWidget index={4} signers={signers} master={a.account_id} high={high} />
          {/* Four columns leave half a row beside the signers; six do not, and the full list is the sheet below. */}
          <AccountFlagsWidget index={5} flags={FLAGS} state={a.flags} className="@min-[1256px]:hidden" />
        </div>
      </div>

      <Card size="sm" className="min-w-0 gap-0 py-0">
        <CardHeader className="border-b pt-(--card-spacing)">
          <CardTitle>Signers</CardTitle>
          <CardDescription>
            {signers.length} key{signers.length === 1 ? "" : "s"} · each bar is
            the key&apos;s weight towards the high threshold
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ul aria-label="Account signers" className="divide-y">
            {signers.map((s) => (
              <SignerRow
                key={s.key}
                signer={s}
                isMaster={s.key === a.account_id}
                thresholds={a.thresholds}
              />
            ))}
          </ul>
        </CardContent>
      </Card>

      <div className="explorer-grid lg:grid-cols-2">
        <Card size="sm" className="min-w-0 gap-0 py-0">
          <CardHeader className="border-b pt-(--card-spacing)">
            <CardTitle>Issuer flags</CardTitle>
            <CardDescription>
              Control how this account&apos;s own assets can be held.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <ul className="divide-y">
              {FLAGS.map((flag) => {
                // A flag the response did not carry is unreported, not off.
                const state = accountFlagState(a.flags, flag.key), on = state === "on";
                return (
                  <li
                    key={flag.key}
                    className="flex items-start justify-between gap-3 px-(--card-spacing) py-2"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-medium">{flag.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {state === "unreported" ? "The source did not report this flag." : on ? flag.on : flag.off}
                      </span>
                    </div>
                    <Badge
                      variant={on ? (flag.key === "auth_clawback_enabled" || flag.key === "auth_revocable" ? "destructive" : "success") : "outline"}
                      className="shrink-0"
                    >
                      {state === "unreported" ? "Not reported" : on ? "On" : "Off"}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        <Card size="sm" className="min-w-0 gap-0 py-0">
          <CardHeader className="border-b pt-(--card-spacing)">
            <CardTitle>Account settings</CardTitle>
            <CardDescription>Current on-chain values, read-only.</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <dl className="divide-y text-sm">
              <Setting label="Home domain">
                {a.home_domain ? (
                  <a
                    href={`https://${a.home_domain}/.well-known/stellar.toml`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 hover:underline"
                  >
                    <Globe16Regular className="size-3.5 text-muted-foreground" />
                    {a.home_domain}
                  </a>
                ) : (
                  <span className="text-muted-foreground">Not set</span>
                )}
              </Setting>
              <Setting label="Sequence">
                <span className="font-mono tabular-nums">{a.sequence}</span>
                <CopyButton value={a.sequence} label="Copy sequence" iconOnly />
              </Setting>
              <Setting label="Subentries">
                <span className="tabular-nums">{number(a.subentry_count)}</span>
              </Setting>
              <Setting label="Reserve sponsorship">
                <span className={cn("tabular-nums", a.num_sponsoring == null && a.num_sponsored == null && "text-muted-foreground")}>
                  {accountSponsorshipLabel(a.num_sponsoring, a.num_sponsored)}
                </span>
              </Setting>
              <Setting label="Last modified">
                <Link
                  href={`/ledgers/${a.last_modified_ledger}`}
                  prefetch={false}
                  className="tabular-nums hover:underline"
                >
                  Ledger {number(a.last_modified_ledger)}
                </Link>
              </Setting>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function SignerRow({
  signer,
  isMaster,
  thresholds,
}: {
  signer: { key: string; weight: number; type: string };
  isMaster: boolean;
  thresholds: Record<string, number>;
}) {
  const accountKey = signer.type === "ed25519_public_key";
  const disabled = signer.weight === 0;
  // A threshold the response did not carry is unknown, not zero.
  const high = accountThreshold(thresholds, "high_threshold");
  return (
    <li
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-(--card-spacing) py-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto]",
        disabled && "opacity-60",
      )}
    >
      <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-3">
        {!accountKey && (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
            <Key16Regular className="size-4 text-muted-foreground" />
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-1">
            {accountKey ? (
              <Address id={signer.key} full copy />
            ) : (
              <>
                <span
                  className="truncate font-mono text-sm"
                  title={signer.key}
                >
                  <span className="hidden md:inline">{signer.key}</span>
                  <span className="md:hidden">{shorten(signer.key, 8)}</span>
                </span>
                <CopyButton
                  value={signer.key}
                  label="Copy signer key"
                  iconOnly
                />
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {isMaster && (
              <Badge variant="secondary">
                Master key
              </Badge>
            )}
            <Badge variant="outline">
              {SIGNER_TYPES[signer.type] ?? signer.type.replaceAll("_", " ")}
            </Badge>
            {disabled && (
              <Badge variant="outline">
                <ShieldError16Regular data-icon="inline-start" />
                Disabled
              </Badge>
            )}
          </div>
        </div>
      </div>
      <div className="col-span-2 col-start-1 row-start-2 flex items-center gap-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
        <Progress
          value={high === null ? 0 : Math.min(100, (signer.weight / Math.max(high, 1)) * 100)}
          aria-label={`Weight ${signer.weight}; the high threshold is ${high ?? "not reported"}`}
          className="h-1.5"
        />
        <span className="w-8 text-right text-sm tabular-nums">
          {signer.weight}
        </span>
      </div>
      <div
        className="col-start-2 row-start-1 flex items-center gap-1 sm:col-start-3"
        aria-label="Thresholds this key meets alone"
      >
        {LEVELS.map((level) => {
          const need = accountThreshold(thresholds, level.key);
          const ok = !disabled && need !== null && signer.weight >= need;
          return (
            <Badge
              key={level.key}
              variant={ok ? "success" : "outline"}
              title={need === null ? `${level.label} threshold not reported` : `${level.label} threshold ${ok ? "met" : "not met"} by this key alone`}
              className={cn(!ok && "text-muted-foreground")}
            >
              {ok && <Checkmark16Regular data-icon="inline-start" />}
              {level.label[0]}
            </Badge>
          );
        })}
      </div>
    </li>
  );
}

function Setting({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-(--card-spacing) py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1 text-right">{children}</dd>
    </div>
  );
}
