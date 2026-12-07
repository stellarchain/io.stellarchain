"use client";
import type { ReactNode } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import {
  Card,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useClaimableCollection } from "@/hooks/use-claimable-collection";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { useIssuedAssetCollection } from "@/hooks/use-issued-asset-collection";
import { claimableCollectionPath, type ClaimableCollectionRow } from "@/lib/claimable-collection-read";
import { issuedAssetCollectionPath, type IssuedAssetCollectionRow } from "@/lib/issued-asset-collection-read";
import { RecordContinuation } from "./infinite-scroll";
import {
  type Collection,
  directoryObservedSupply,
  assetTrustlineCount,
} from "@/lib/explorer-discovery";
import { type AccountRecord, decodeAccountData } from "@/lib/entity-breakdown";
import { shorten, number } from "@/lib/stellar-model";
import { formatAccountBalance } from "@/lib/account-balances";
import { assetRecordLogo } from "@/lib/asset-icons";
import { AssetIdentity, PageLoading, QueryError } from "./discovery-ui";
import { EntityPreviewLink, CopyButton } from "./entity-controls";
import { RecordEmpty } from "./record-feed";
import { useStellar } from "./stellar-provider";
import { claimWindow, conditionKind } from "@/lib/claimable-insights";
import { StatusPill, type Tone } from "@/widgets/stellar/_parts";
import {
  ArrowRight16Regular,
  ArrowSwap16Regular,
  CoinMultiple16Regular,
  Database16Regular,
  Drop16Regular,
  Gift16Regular,
} from "@fluentui/react-icons";
interface Offer {
  id: string;
  paging_token: string;
  amount: string;
  price: string;
  price_r?: { n: number; d: number };
  selling: { asset_type: string; asset_code?: string; asset_issuer?: string };
  buying: { asset_type: string; asset_code?: string; asset_issuer?: string };
  last_modified_ledger?: number;
}
const utcDate = (time: number) => new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/**
 * A claim predicate in words: whether this account can claim now, and when
 * that changes. The exact predicate stays available as the cell's title. A
 * predicate that cannot be verified is shown as written, never guessed.
 */
function claimTerms(predicate: unknown, now: number, created: number): { tone: Tone; state: string; note: string } | null {
  if (!predicate || now <= 0) return null;
  try {
    const window = claimWindow(predicate, now, created);
    if (conditionKind(predicate) === "unconditional") return { tone: "green", state: "Claimable", note: "At any time" };
    if (window.open) return { tone: "green", state: "Claimable", note: window.closesAt !== null ? "Until " + utcDate(window.closesAt) : "No closing time" };
    if (window.opensAt !== null) return { tone: "yellow", state: "Time-locked", note: "Opens " + utcDate(window.opensAt) };
    return { tone: "neutral", state: "Lapsed", note: "The claim window has closed" };
  } catch {
    return null;
  }
}
const offerAsset = (a: Offer["selling"]) =>
  a.asset_type === "native" ? "XLM" : `${a.asset_code}:${a.asset_issuer}`;
export function AccountResources({
  account,
  view,
}: {
  account: AccountRecord;
  view: "issued" | "offers" | "claimable" | "pools" | "data";
}) {
  const params = useSearchParams(),
    router = useRouter(),
    pathname = usePathname(),
    cursor = params.get("resource_cursor") ?? "",
    id = account.account_id;
  const { now } = useStellar();
  const offers = useInfiniteExplorerRead<Collection<Offer>>(view === "offers"
    ? `/accounts/${id}/offers?limit=50&order=desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`
    : null);
  const issued = useIssuedAssetCollection(view === "issued"
    ? issuedAssetCollectionPath({ issuer: id, limit: 50, order: "desc", cursor })
    : null);
  const claims = useClaimableCollection(view === "claimable" ? claimableCollectionPath({ limit: 50, claimant: id, cursor }) : null);
  const read = view === "claimable" ? claims : view === "issued" ? issued : offers,
    rows = read.data?._embedded.records ?? [],
    shares = account.balances.filter(
      (b) => b.asset_type === "liquidity_pool_shares" && b.liquidity_pool_id,
    ),
    data = Object.entries(account.data ?? {});
  const query = (params.get("q") ?? "").trim().toLowerCase(),
    side = params.get("offer_side") ?? "";
  const matches = (...fields: (string | number | undefined | null)[]) =>
    !query ||
    fields.some(
      (field) => field != null && String(field).toLowerCase().includes(query),
    );
  const assetText = (asset: Offer["selling"]) =>
    [asset.asset_code ?? "XLM", asset.asset_issuer];
  const visibleRows = rows.filter((row) => {
    if (view === "issued") {
      const asset = row as IssuedAssetCollectionRow;
      return matches(asset.asset_code, asset.asset_issuer);
    }
    if (view === "offers") {
      const offer = row as Offer;
      return side === "selling"
        ? matches(...assetText(offer.selling))
        : side === "buying"
          ? matches(...assetText(offer.buying))
          : matches(
              offer.id,
              ...assetText(offer.selling),
              ...assetText(offer.buying),
            );
    }
    const claim = row as ClaimableCollectionRow;
    return matches(claim.id, claim.asset, claim.amount);
  });
  const visibleShares = shares.filter((b) => matches(b.liquidity_pool_id)),
    visibleData = data.filter(([key, value]) =>
      matches(key, decodeAccountData(value)),
    );
  const clearSearch = () => {
    const next = new URLSearchParams(params);
    next.delete("q");
    next.delete("offer_side");
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const update = (value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set("resource_cursor", value);
    else next.delete("resource_cursor");
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const title = {
      issued: "Issued assets",
      offers: "Open DEX offers",
      claimable: "Claimable balances",
      pools: "Liquidity pool positions",
      data: "Account data",
    }[view],
    description = {
      issued:
        "Assets with this exact issuer account. Reported supply may cover only observed state.",
      offers:
        "Open Stellar DEX offers. The amount is the quantity being sold; price is buying units per selling unit.",
      claimable:
        "Balances naming this account as a claimant. Predicates determine when a claim is allowed.",
      pools:
        "Pool-share trustlines held by this account, from its current balances. Shares are not the underlying reserve amounts.",
      data: "On-chain key/value entries. Text is decoded from base64 when valid UTF-8; binary values retain their original encoding.",
    }[view];
  const total =
    view === "pools"
      ? shares.length
      : view === "data"
        ? data.length
        : rows.length;
  const count =
    view === "pools"
      ? visibleShares.length
      : view === "data"
        ? visibleData.length
        : visibleRows.length;
  const empty = count
    ? null
    : total
      ? {
          icon: undefined,
          title: "No matching " + title.toLowerCase(),
          description: "Nothing loaded here matches this search.",
          filtered: true,
        }
      : {
        issued: {
          icon: <CoinMultiple16Regular />,
          title: "No issued assets",
          description: "This account is not the issuer of any asset.",
        },
        offers: {
          icon: <ArrowSwap16Regular />,
          title: "No open offers",
          description: "This account has no open offers on the Stellar DEX.",
        },
        claimable: {
          icon: <Gift16Regular />,
          title: "No claimable balances",
          description: "No balances name this account as a claimant.",
        },
        pools: {
          icon: <Drop16Regular />,
          title: "No pool positions",
          description: "This account holds no liquidity pool shares.",
        },
        data: {
          icon: <Database16Regular />,
          title: "No data entries",
          description: "No key/value entries are set on this account.",
        },
      }[view] as { icon?: ReactNode; title: string; description: string; filtered?: boolean };
  return (
    <section aria-label={title} className="explorer-section">
      <QueryError error={read.error} retry={view === "issued" || view === "claimable" ? read.retryHead : read.retry} />
    <Card className="min-w-0 gap-0 py-0" aria-busy={read.loading}>
      <CardContent className="px-0 [&_td:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:first-child]:pl-3 [&_th:last-child]:pr-3">
        {read.loading ? (
          <PageLoading />
        ) : empty ? (
          !read.error && (
            <RecordEmpty
              icon={empty.icon}
              filtered={empty.filtered}
              title={empty.title}
              description={empty.description}
              action={
                empty.filtered ? (
                  <Button variant="outline" size="sm" onClick={clearSearch}>
                    Clear search
                  </Button>
                ) : undefined
              }
            />
          )
        ) : view === "issued" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Asset</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Reported trustlines</TableHead>
                <TableHead className="text-right">Observed supply</TableHead>
                <TableHead className="hidden md:table-cell">Coverage</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(visibleRows as IssuedAssetCollectionRow[]).map((a) => {
                const trustlines = assetTrustlineCount(a.accounts);
                return (
                <TableRow key={`${a.asset_code}:${a.asset_issuer}`}>
                  <TableCell className="w-full max-w-0">
                    <AssetIdentity
                      asset={`${a.asset_code}:${a.asset_issuer}`}
                      image={assetRecordLogo(a) ?? undefined}
                    />
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {trustlines === null ? "—" : number(trustlines)}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {directoryObservedSupply(a) ?? "—"}
                    <span className="block font-sans text-[11px] text-tertiary sm:hidden">{trustlines === null ? "Trustlines unknown" : number(trustlines) + " trustlines"}</span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Badge variant="outline">
                      {a.coverage?.complete === true
                        ? "Source complete"
                        : "Observed state"}
                    </Badge>
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : view === "offers" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Offer</TableHead>
                <TableHead className="text-right">Amount to sell</TableHead>
                <TableHead className="text-right">
                  Price<span className="hidden sm:inline"> · buying/selling</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(visibleRows as Offer[]).map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="w-full max-w-0">
                    <div className="flex min-w-0 flex-col leading-tight">
                      <span className="flex min-w-0 items-center gap-1.5 font-medium">
                        <span className="min-w-0 truncate">
                          <EntityPreviewLink reference={{ kind: "asset", id: offerAsset(o.selling) }}>{o.selling.asset_code ?? "XLM"}</EntityPreviewLink>
                        </span>
                        <ArrowRight16Regular aria-label="for" className="size-3.5 shrink-0 text-tertiary" />
                        <span className="min-w-0 truncate">
                          <EntityPreviewLink reference={{ kind: "asset", id: offerAsset(o.buying) }}>{o.buying.asset_code ?? "XLM"}</EntityPreviewLink>
                        </span>
                      </span>
                      <span className="truncate font-mono text-[11px] text-tertiary" title={"Offer " + o.id}>#{o.id}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatAccountBalance(o.amount)}
                    <span className="block font-sans text-[11px] text-tertiary">{o.selling.asset_code ?? "XLM"}</span>
                  </TableCell>
                  <TableCell
                    className="text-right font-mono tabular-nums"
                    title={
                      o.price_r
                        ? `Exact ratio: ${o.price_r.n}/${o.price_r.d}`
                        : undefined
                    }
                  >
                    {o.price}
                    <span className="block font-sans text-[11px] text-tertiary">{o.buying.asset_code ?? "XLM"} each</span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : view === "claimable" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Balance</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Claim window</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(visibleRows as ClaimableCollectionRow[]).map((c) => {
                const predicate = c.claimants.find((claimant) => claimant.destination === id)?.predicate;
                const terms = claimTerms(predicate, now, Date.parse(c.last_modified_time ?? ""));
                const exact = predicate === undefined ? undefined : JSON.stringify(predicate);
                return (
                <TableRow key={c.id}>
                  <TableCell className="w-full max-w-0">
                    <div className="flex min-w-0 flex-col leading-tight">
                      <span className="min-w-0 truncate font-medium">
                        <EntityPreviewLink
                          reference={{
                            kind: "asset",
                            id: c.asset === "native" ? "XLM" : c.asset,
                          }}
                        >
                          {c.asset === "native" ? "XLM" : c.asset.split(":")[0]}
                        </EntityPreviewLink>
                      </span>
                      <span className="min-w-0 truncate font-mono text-[11px]">
                        <EntityPreviewLink reference={{ kind: "claimable", id: c.id }}>{shorten(c.id, 8)}</EntityPreviewLink>
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatAccountBalance(c.amount)}
                  </TableCell>
                  <TableCell title={exact ? "Exact predicate: " + exact : undefined}>
                    {terms ? (
                      <span className="flex flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:gap-2">
                        <StatusPill tone={terms.tone}>{terms.state}</StatusPill>
                        <span className="text-xs text-secondary">{terms.note}</span>
                      </span>
                    ) : (
                      <span className="block max-w-xs font-mono text-xs break-all whitespace-normal text-secondary">{exact ?? "Inspect balance conditions"}</span>
                    )}
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : view === "pools" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Liquidity pool</TableHead>
                <TableHead className="text-right">Exact pool shares</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleShares.map((b) => (
                <TableRow key={b.liquidity_pool_id}>
                  <TableCell className="w-full max-w-0 truncate font-mono" title={b.liquidity_pool_id}>
                    <EntityPreviewLink
                      reference={{ kind: "pool", id: b.liquidity_pool_id! }}
                    >
                      {/* Phones keep the share amount on screen; the id shortens instead. */}
                      <span className="sm:hidden">{shorten(b.liquidity_pool_id!, 6)}</span>
                      <span className="hidden sm:inline">{shorten(b.liquidity_pool_id!, 14)}</span>
                    </EntityPreviewLink>
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {formatAccountBalance(b.balance)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Key</TableHead>
                <TableHead>Decoded value</TableHead>
                <TableHead><span className="hidden sm:inline">Base64</span><span className="sr-only sm:hidden">Copy base64</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleData.map(([key, value]) => (
                <TableRow key={key}>
                  <TableCell className="max-w-28 whitespace-normal break-all font-mono sm:max-w-48">
                    {key}
                  </TableCell>
                  <TableCell className="max-w-lg whitespace-pre-wrap break-all font-mono text-xs">
                    {decodeAccountData(value) ?? "Binary data · view base64"}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <code className="hidden max-w-44 truncate text-xs sm:block" title={value}>
                        {value}
                      </code>
                      <CopyButton
                        iconOnly
                        label="Copy base64 value"
                        value={value}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {count > 0 && (
        <CardFooter className="flex flex-col items-stretch gap-1 px-3 py-3">
          {(view === "issued" || view === "offers" || view === "claimable") && (
            <div className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
              {cursor && (
                <Button size="sm" variant="ghost" onClick={() => update(null)}>
                  Back to latest
                </Button>
              )}
              <RecordContinuation
                read={read}
                count={rows.length}
                label={title.toLowerCase()}
              />
            </div>
          )}
          <p className="text-center text-xs text-muted-foreground">
            {description}
          </p>
        </CardFooter>
      )}
    </Card>
    </section>
  );
}
