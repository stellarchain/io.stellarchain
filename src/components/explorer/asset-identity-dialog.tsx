"use client";
import Link from "next/link";
import {
  ArrowRight16Regular,
  ArrowUpRight16Regular,
  Fingerprint16Regular,
  Info16Regular,
  QuestionCircle16Regular,
  ShieldCheckmark16Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { Separator } from "@/components/ui/separator";
import { CopyButton } from "./entity-controls";
import { directoryPrice, type MarketRow } from "./asset-market-model";
import type { EstablishedCatalog } from "@/lib/asset-ranking";
import { issuerReviewHistory } from "@/lib/asset-identity";

const date = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
export function AssetIdentityButton({
  row,
}: {
  row: Pick<MarketRow, "id" | "code" | "issuer" | "identity" | "established">;
}) {
  const { status, reference } = row.identity;
  const historical = reference && !row.established ? issuerReviewHistory(reference.id).filter(review => review.checkedAt !== reference.checkedAt) : [];
  const label =
    status === "confirmed"
      ? "Issuer checked"
      : status === "different_issuer"
        ? "Different issuer"
        : status === "stale"
          ? "Issuer review expired"
          : status === "native"
            ? "Stellar native asset"
            : "Issuer not reviewed";
  const title = row.established ? "Why this rank?" : "Issuer identity";
  return (
    <Dialog>
      <Tooltip>
        <TooltipTrigger asChild>
          <DialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={
                row.code + " issuer details · " + (row.issuer ?? "native")
              }
            >
              {status === "confirmed" ? (
                <ShieldCheckmark16Regular />
              ) : status === "different_issuer" ? (
                <Fingerprint16Regular />
              ) : (
                <QuestionCircle16Regular />
              )}
            </Button>
          </DialogTrigger>
        </TooltipTrigger>
        <TooltipContent>
          {label}
          {row.established ? " · Why this rank?" : ""}
        </TooltipContent>
      </Tooltip>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {row.code} · {title}
          </DialogTitle>
          <DialogDescription>
            {status === "confirmed"
              ? "The exact code and issuer match an official published address. This checks identity, not investment quality or safety."
              : status === "different_issuer"
                ? "This asset shares a symbol with a reviewed asset, but has a different issuer. A matching name or logo does not make them the same asset."
                : status === "stale"
                  ? "An earlier review matched the exact code and issuer. The review is past its due date and requires fresh evidence."
                  : status === "native"
                    ? "XLM is Stellar’s native asset. It has no issuing account or trustline requirement."
                    : "This issuer has not been independently reviewed here. Missing verification does not mean the asset is fraudulent."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <Badge variant="outline">{label}</Badge>
          <CopyButton value={row.id} label="Copy exact asset ID" iconOnly />
        </div>
        <p className="break-all font-mono text-xs">{row.id}</p>
        {status === "different_issuer" && reference && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">
              Reviewed {reference.code} · {reference.organization}
            </p>
            <Button variant="outline" size="sm" asChild>
              <Link href={"/assets/" + encodeURIComponent(reference.id)}>
                {reference.name}
                <ArrowRight16Regular data-icon="inline-end" />
              </Link>
            </Button>
            <p className="break-all font-mono text-xs text-muted-foreground">
              {reference.id}
            </p>
          </div>
        )}
        {reference && (
          <>
            <Separator />
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">{status === "stale" ? "Expired issuer evidence" : "Official issuer evidence"}</p>
              {reference.evidence.map((evidence) => (
                <Button
                  key={evidence.url}
                  variant="link"
                  asChild
                  className="h-auto justify-start whitespace-normal p-0 text-left"
                >
                  <a
                    href={evidence.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {evidence.title}
                    <ArrowUpRight16Regular data-icon="inline-end" />
                  </a>
                </Button>
              ))}
              <p className="text-xs text-muted-foreground">
                Checked {date(reference.checkedAt)} · {status === "stale" ? "expired" : "review due"}{" "}
                {date(reference.expiresAt)}
              </p>
              {historical.length > 0 && (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">Earlier reviews</summary>
                  <ul className="mt-2 flex flex-col gap-1">
                    {historical.map(review => <li key={review.checkedAt}>
                      <time dateTime={review.checkedAt}>{date(review.checkedAt)}</time>{" · "}
                      {review.evidence.map((evidence, index) => <span key={evidence.url}>{index > 0 && " · "}<a href={evidence.url} target="_blank" rel="noopener noreferrer" className="text-ios-blue underline">{evidence.title}</a></span>)}
                    </li>)}
                  </ul>
                </details>
              )}
            </div>
          </>
        )}
        {row.established && (
          <>
            <Separator />
            <div className="flex flex-col gap-3">
              <p className="text-sm font-medium">
                Rank #{row.established.ranking.rank} · 30D market quality
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Executable sell depth · 2%
                  </dt>
                  <dd className="mt-1 tabular-nums">
                    {directoryPrice(
                      Number(row.established.quality.current_sell_depth),
                    )}{" "}
                    USDC
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    30D median depth
                  </dt>
                  <dd className="mt-1 tabular-nums">
                    {directoryPrice(
                      Number(row.established.quality.median_depth_30d),
                    )}{" "}
                    USDC
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Distinct active accounts
                  </dt>
                  <dd className="mt-1 tabular-nums">
                    {BigInt(
                      row.established.quality.active_accounts_30d,
                    ).toLocaleString("en-US")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Adjusted 30D volume
                  </dt>
                  <dd className="mt-1 tabular-nums">
                    {directoryPrice(
                      Number(row.established.quality.adjusted_volume_30d),
                    )}{" "}
                    USDC
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-muted-foreground">
                {row.established.quality.observed_days}/30 observed days.
                Accounts are not unique people. A market-quality rank is not a
                safety rating.
              </p>
            </div>
          </>
        )}
        <DialogFooter>
          <Button variant="outline" asChild>
            <Link href={"/assets/" + encodeURIComponent(row.id)}>
              Explore this asset
              <ArrowRight16Regular data-icon="inline-end" />
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AssetRankingDetails({
  data,
  retry,
  orderLabel,
}: {
  data?: EstablishedCatalog;
  retry: () => void;
  orderLabel: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="How assets are selected"
        >
          <Info16Regular />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {data?.discovery_mode === "market_quality"
              ? "30D market quality"
              : "A reviewed starting point"}
          </DialogTitle>
          <DialogDescription>
            {data?.discovery_mode === "market_quality"
              ? "Issuer identity is checked before market quality is ranked. The ranking uses a fixed snapshot and 30 completed UTC days."
              : "Established currently shows a small selection whose exact issuer addresses were checked against official project documentation."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm">
          {data?.discovery_mode === "market_quality" ? (
            <p>
              Model {data.ranking?.model} · snapshot {data.ranking?.snapshot_id}
              . Open an asset’s shield icon to see its issuer evidence and
              market measurements.
            </p>
          ) : (
            <>
              <p>
                Market-quality ranking is not available yet. These assets are
                ordered by {orderLabel} within this selection; no quality score
                is assigned.
              </p>
              {data?.selection?.reason ? (
                <p className="text-muted-foreground">
                  {data?.selection?.reason} These are issuer-reviewed assets,
                  not market-quality ranks.
                </p>
              ) : null}
              <p>
                Asset names, logos and a matching stellar.toml file cannot
                verify a brand on their own. Each shield opens the official
                evidence for that exact issuer.
              </p>
            </>
          )}
          <p className="text-muted-foreground">
            All assets preserves the broader observed catalog, including
            unreviewed and different-issuer assets. Inclusion or exclusion is
            not a safety assessment.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={retry}>
            Check availability again
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
