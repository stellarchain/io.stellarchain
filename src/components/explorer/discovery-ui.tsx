"use client";
import { Fragment, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Info, RefreshCw, Star } from "lucide-react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { assetCode } from "@/lib/explorer-discovery";
import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { entityHref } from "@/lib/stellar-model";
import { Address } from "./address";
import { CopyButton } from "./entity-controls";
import { EntityHero, PageHeader } from "./page-header";
import { Stat, StatBand } from "./stat-band";
import { isRateLimitMessage } from "@/lib/rate-limit-notice";
/**
 * Title of a list page: the visible opening of the page. Page actions never get
 * a row of their own: they belong in the tab-row `ListToolbar` next to the
 * content they act on.
 */
export function PageTitle({
  children,
  eyebrow,
  icon,
  accent,
  description,
}: {
  children: string;
  eyebrow?: ReactNode;
  icon?: ComponentProps<typeof PageHeader>["icon"];
  accent?: string;
  description?: ReactNode;
}) {
  return <PageHeader title={children} eyebrow={eyebrow} icon={icon} accent={accent} description={description} />;
}

/** Visible heading for detail pages whose title is the record's identity. */
export function PageHeading({
  title,
  description,
  actions,
  eyebrow,
  badges,
  identifier,
}: {
  title: string;
  /** One short line; it is the header's second line, after the kind and identifier. */
  description: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  badges?: ReactNode;
  identifier?: ReactNode;
}) {
  return <EntityHero title={title} facts={description} actions={actions} kind={eyebrow} badges={badges} identifier={identifier} />;
}
/** Summary figures as one band; the name is kept for its existing callers. */
export function MetricCards({
  items,
  loading = false,
}: {
  items: { label: string; value: ReactNode; note?: ReactNode }[];
  loading?: boolean;
}) {
  return (
    <StatBand columns={items.length === 3 ? 3 : items.length === 5 ? 5 : items.length === 2 ? 2 : 4}>
      {items.map((item) => (
        <Stat key={item.label} label={item.label} value={item.value} note={item.note} loading={loading} />
      ))}
    </StatBand>
  );
}
export function QueryError({
  error,
  retry,
  rateLimited,
  historyGap,
}: {
  error?: string;
  retry: () => void;
  rateLimited?: boolean;
  historyGap?: { code: "before_history"; node?: string; request: string; cursor?: string; ledger?: number; older: boolean };
}) {
  if (!error || (rateLimited ?? isRateLimitMessage(error))) return null;
  const details = historyGap && [
    ["Response", `HTTP 410 ${historyGap.code}`],
    ["Network", EXPLORER_NETWORK.label],
    ["Request", `GET ${historyGap.request}`],
    ["Cursor", historyGap.cursor],
    ["Ledger", historyGap.ledger],
    ["Orion node", historyGap.node],
  ].filter(([, value]) => value !== undefined);
  return (
    <Alert variant="destructive">
      <Info />
      <AlertTitle>
        {historyGap
          ? <h3>{historyGap.older ? "Older history unavailable" : "Requested history unavailable"}</h3>
          : error.toLowerCase().includes("not found")
          ? "Record not found"
          : "Data unavailable"}
      </AlertTitle>
      <AlertDescription className="flex min-w-0 flex-col items-start gap-3">
        <span>{error}</span>
        {details && (
          <details className="w-full min-w-0 text-xs">
            <summary className="w-fit cursor-pointer rounded-sm font-medium text-heading focus-visible:outline-2 focus-visible:outline-ring">
              Request details
            </summary>
            <dl className="my-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-secondary">
              {details.map(([label, value]) => (
                <Fragment key={label}>
                  <dt>{label}</dt>
                  <dd className="break-all font-mono">{value}</dd>
                </Fragment>
              ))}
            </dl>
            <CopyButton value={details.map(([label, value]) => `${label}: ${value}`).join("\n")} label="Copy diagnostics" />
          </details>
        )}
        <Button variant="outline" size="sm" onClick={retry}>
          <RefreshCw data-icon="inline-start" />
          {historyGap?.older ? "Retry older history" : "Try again"}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
export function AssetIdentity({
  asset,
  image,
  name,
  issuer = true,
}: {
  asset: string;
  image?: string;
  name?: string;
  issuer?: boolean;
}) {
  const code = assetCode(asset);
  const account = asset.split(":")[1];
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar>
        <AvatarImage
          src={image?.startsWith("https://") ? image : undefined}
          alt=""
        />
        <AvatarFallback>{code.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col gap-0.5">
        <Button variant="link" className="h-auto w-fit p-0" asChild>
          <Link
            href={entityHref({
              kind: "asset",
              id: asset === "native" ? "XLM" : asset,
            })}
          >
            {code}
          </Link>
        </Button>
        {issuer && account ? (
          <Address id={account} className="text-muted-foreground" />
        ) : (
          <span className="truncate text-xs text-muted-foreground">
            {name ?? (asset === "native" ? "Stellar Lumens" : "")}
          </span>
        )}
      </div>
    </div>
  );
}
export function WatchButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${active ? "Remove" : "Add"} ${label} ${active ? "from" : "to"} watchlist`}
          aria-pressed={active}
          onClick={onClick}
        >
          <Star fill={active ? "currentColor" : "none"} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {active ? "Remove from watchlist" : "Add to watchlist"}
      </TooltipContent>
    </Tooltip>
  );
}
export function ChangeBadge({ value }: { value: number | null }) {
  const rounded = value === null ? null : Math.round(value * 100) / 100;
  return value === null ? (
    <span className="text-muted-foreground">—</span>
  ) : (
    <Badge variant={rounded! < 0 ? "destructive" : "success"}>
      {rounded! > 0 ? "+" : ""}
      {rounded!.toFixed(2)}%
    </Badge>
  );
}

export function DetailLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Button variant="link" className="h-auto p-0" asChild>
      <Link href={href}>
        {children}
        <ArrowRight data-icon="inline-end" />
      </Link>
    </Button>
  );
}
export function InfoLabel({
  children,
  info,
  label,
}: {
  children: ReactNode;
  info: string;
  /** Accessible subject when `children` is not plain text. */
  label?: string;
}) {
  const subject =
    label ?? (typeof children === "string" ? children : "this value");
  return (
    <div className="flex items-center gap-1">
      {children}
      <InfoTooltip label={`About ${subject}`}>{info}</InfoTooltip>
    </div>
  );
}
/**
 * First-viewport placeholder for a record page: identity, summary figures,
 * section tabs and rows. It is at least one viewport tall so the footer stays
 * below the fold until the record arrives.
 */
export function DetailSkeleton({ label = "record" }: { label?: string }) {
  return (
    <div
      className="explorer-page min-h-svh"
      role="status"
      aria-label={`Loading ${label}`}
    >
      <div className="flex items-center gap-4 pt-2 md:pt-5" aria-hidden="true">
        <Skeleton className="size-12 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-7 w-full max-w-md rounded-lg" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
      </div>
      {/* The shape of a record's board: its fact widgets. */}
      <div className="shelf-grid" aria-hidden="true">
        <div className="bento">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="rounded-widget" />
          ))}
        </div>
      </div>
      <Skeleton className="h-8 w-80 max-w-full rounded-[10px]" aria-hidden="true" />
      <Card className="gap-0 py-0" aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => (
          <div
            key={index}
            className="flex h-12 items-center justify-between gap-4 border-b-[0.5px] border-split px-4 last:border-0"
          >
            <Skeleton className="h-4 w-56 max-w-[60%]" />
            <Skeleton className="h-4 w-24" />
          </div>
        ))}
      </Card>
    </div>
  );
}
export function PageLoading({ label = "records" }: { label?: string }) {
  return (
    <div
      className="flex min-h-24 items-center justify-center gap-2.5 py-6"
      role="status"
      aria-label={`Loading ${label}`}
    >
      <Spinner aria-hidden="true" className="text-muted-foreground" />
      <span className="text-[0.8125rem] text-muted-foreground">Loading {label}…</span>
    </div>
  );
}
