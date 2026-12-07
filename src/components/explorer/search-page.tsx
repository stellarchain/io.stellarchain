"use client";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight16Regular, Search16Regular } from "@fluentui/react-icons";
import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group";
import { FieldGroup, Field } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import { useIssuedAssetCollection } from "@/hooks/use-issued-asset-collection";
import { RecordContinuation } from "./infinite-scroll";
import { RecordEmpty } from "./record-feed";
import { useInvestigations } from "@/hooks/use-investigations";
import { useDirectory } from "@/hooks/use-directory";
import { directoryDescription, directorySearch, directoryVerificationText, directoryVerified } from "@/lib/directory";
import { labelMatches } from "@/lib/search-board";
import { federationQuery } from "@/lib/federation";
import { useFederationLookup } from "@/hooks/use-federation-lookup";
import { FederationResult } from "./federation-result";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { DirectoryMark } from "./directory-label";
import { chainAssetKey, assetTrustlineCount } from "@/lib/explorer-discovery";
import { issuedAssetCollectionPath } from "@/lib/issued-asset-collection-read";
import { PAGE_INTROS } from "@/lib/page-intros";
import {
  classifySearch,
  entityHref,
  shorten,
  number,
} from "@/lib/stellar-model";
import { PageTitle, QueryError, PageLoading } from "./discovery-ui";
import { Address, isAddress } from "./address";
import { Sheet } from "@/widgets/stellar/_parts";
import { KindGlyph } from "@/widgets/stellar/_analytics-parts";
import { SearchIssuersWidget } from "@/widgets/stellar/search-issuers";
import { SearchTrustlinesWidget } from "@/widgets/stellar/search-trustlines";
import { SearchLeaderWidget } from "@/widgets/stellar/search-leader";
import { SearchLabelsWidget } from "@/widgets/stellar/search-labels";
import { SearchMatchWidget } from "@/widgets/stellar/search-match";
import { SearchFormatsWidget } from "@/widgets/stellar/search-formats";
import { SearchRecentWidget } from "@/widgets/stellar/search-recent";

export function SearchPage() {
  const urlQuery = useSearchParams().get("q")?.trim() ?? "";
  return <SearchResults key={urlQuery} urlQuery={urlQuery} />;
}

function SearchResults({ urlQuery }: { urlQuery: string }) {
  const [draft, setDraft] = useState(urlQuery);
  const federation = federationQuery("name", draft);
  const lookup = useFederationLookup();
  const federationState = federation && lookup.state?.query.q === federation.q ? lookup.state : undefined;
  const query = federation?.q ?? urlQuery,
    ref = classifySearch(query),
    router = useRouter(),
    personal = useInvestigations(),
    directory = useDirectory(),
    symbol = ref?.kind === "asset" && !ref.id.includes(":") && ref.id !== "XLM",
    muxedContract = ref?.kind === "muxed-contract";
  // Names resolve through the StellarChain Directory: accounts and contracts whose label matches.
  // Every match is counted; the first 20 are listed.
  const labels = labelMatches(
    directory.index && !federation ? directorySearch(directory.index, query, Infinity).filter(entry => entry.type === "account" || entry.type === "contract") : [],
    20,
    entry => directoryVerified(entry.verification),
  );
  const labelled = labels.shown;
  const read = useIssuedAssetCollection(
    symbol
      ? issuedAssetCollectionPath({ code: ref!.id, limit: 50, order: "desc" })
      : null,
    { live: false },
  );
  const assets = read.data?._embedded.records ?? [];
  // The board reads the issuers loaded so far; an issuer without statistics stays unknown.
  const trustlines = assets.map((asset) => assetTrustlineCount(asset.accounts));
  const known = trustlines.filter((count): count is number => count !== null);
  const total = known.length ? known.reduce((sum, count) => sum + count, 0) : null;
  const most = Math.max(0, ...known);
  const leader = most > 0 ? assets[trustlines.indexOf(most)] : null;
  return (
    <div className="explorer-page">
      <PageTitle
        eyebrow="Search"
        accent={query ? `for “${query.length > 16 ? shorten(query, 6) : query}”` : PAGE_INTROS.search.accent}
        description={PAGE_INTROS.search.description}
      >
        {PAGE_INTROS.search.title}
      </PageTitle>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (federation) {
            void lookup.resolve(federation);
            return;
          }
          const next = draft.trim();
          if (symbol && next === query) read.retry();
          else router.push(`/search?q=${encodeURIComponent(next)}`);
        }}
      >
        <FieldGroup>
          <Field>
            <InputGroup className="h-10">
              <InputGroupInput
                id="global-query"
                name="q"
                aria-label="Address, hash, ledger number, asset code, directory label, or federation name"
                value={draft}
                onChange={event => {
                  lookup.clear();
                  setDraft(event.currentTarget.value);
                }}
                placeholder="Find a Stellar record…"
              />
              <InputGroupAddon>
                <Search16Regular />
              </InputGroupAddon>
              <InputGroupAddon align="inline-end">
                <InputGroupButton type="submit" disabled={federationState?.phase === "loading"}>
                  {federation ? "Resolve federation name" : "Search"}
                  <ArrowRight16Regular data-icon="inline-end" />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </Field>
        </FieldGroup>
      </form>
      <QueryError error={read.error} retry={read.retryHead} />
      <div className="shelf-grid">
        <div className="bento">
          {symbol ? (
            <>
              <SearchIssuersWidget
                index={0}
                code={ref!.id}
                issuers={assets.length}
                unavailable={!read.data && !read.loading}
                more={read.hasMore}
                held={known.filter((count) => count > 0).length}
                empty={known.filter((count) => count === 0).length}
                unknown={assets.length - known.length}
                loading={read.loading}
              />
              <SearchTrustlinesWidget index={1} total={total} counted={known.length} values={[...known].sort((a, b) => b - a)} loading={read.loading} />
              {/* On two columns the board keeps one row, so the first results stay on screen. */}
              <SearchLeaderWidget
                index={2}
                className="@max-[831px]:hidden"
                code={ref!.id}
                issuer={leader ? shorten(leader.asset_issuer, 6) : null}
                share={leader && total ? most / total : null}
                href={leader ? entityHref({ kind: "asset", id: chainAssetKey(leader) }) : undefined}
                loading={read.loading}
              />
              {IS_MAINNET && <SearchLabelsWidget index={3} className="@max-[831px]:hidden" total={labels.total} shown={labelled.length} verified={labels.verified} loading={!directory.index && !directory.error} unavailable={!directory.index && !!directory.error} />}
            </>
          ) : (
            <>
              {ref && (
                <SearchMatchWidget
                  index={0}
                  kind={muxedContract ? "muxed contract" : ref.kind}
                  identifier={isAddress(ref.id) ? <Address id={ref.id} copy /> : <code title={ref.id}>{shorten(ref.id, 12)}</code>}
                  note={muxedContract ? "Base contract and muxed id decoded locally" : "Not read from the network yet"}
                  action={
                    <Button size="sm" asChild>
                      <Link href={entityHref(ref)} onClick={() => { if (ref.kind !== "muxed-contract") personal.remember(query, ref); }}>
                        {muxedContract ? "Inspect address" : `Open ${ref.kind}`}
                        <ArrowRight16Regular data-icon="inline-end" />
                      </Link>
                    </Button>
                  }
                />
              )}
              <SearchFormatsWidget index={ref ? 1 : 0} active={muxedContract ? "contract" : ref?.kind} />
              {!ref && (
                <SearchRecentWidget
                  index={1}
                  items={personal.recent.map((recent) => ({
                    key: recent.ref.kind + recent.ref.id,
                    href: entityHref(recent.ref),
                    kind: recent.ref.kind,
                    label: isAddress(recent.ref.id) ? <Address id={recent.ref.id} link={false} /> : shorten(recent.query, 18),
                  }))}
                />
              )}
            </>
          )}
        </div>
      </div>
      {symbol ? (
        <Card>
          <CardHeader>
            <CardTitle>Assets matching {query}</CardTitle>
            <CardDescription>
              A code can have many issuers. Choose its exact identity.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {read.loading ? (
              <PageLoading label="assets" />
            ) : !assets.length ? (
              read.data &&
              !read.error && (
                <RecordEmpty
                  filtered
                  title="No matching assets"
                  description="No issued assets matched this exact code; codes are case-sensitive."
                />
              )
            ) : (
              <Table aria-label={`Assets matching ${query}`}>
                <TableHeader>
                  <TableRow>
                    <TableHead className="sm:w-[18%]">Code</TableHead>
                    <TableHead className="sm:w-[30%]">Issuer</TableHead>
                    <TableHead className="text-right">
                      Trustlines
                    </TableHead>
                    <TableHead className="w-px">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assets.map((a, index) => {
                    const id = chainAssetKey(a);
                    const count = trustlines[index];
                    return (
                      <TableRow key={id}>
                        <TableCell>
                          <span className="flex items-center gap-2 font-medium">
                            {/* Phones keep the four columns on screen: the glyph and the share bar start at sm. */}
                            <KindGlyph kind="asset" className="size-6 max-sm:hidden [&_svg]:size-3.5" />
                            {a.asset_code}
                          </span>
                        </TableCell>
                        <TableCell>
                          {/* A long directory label truncates on phones, so the row's action stays on screen. */}
                          <span className="block max-sm:max-w-[8.5rem]">
                            <Address id={a.asset_issuer} copy />
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {/* The issuer's trustlines against the most trusted loaded issuer: the bar takes the column, so a wide table has no dead middle. */}
                          <span className="ml-auto flex max-w-[22rem] items-center justify-end gap-3">
                            <span aria-hidden className="block h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary max-sm:hidden">
                              <span className="block h-full rounded-full bg-ios-teal" style={{ width: `${count && most ? Math.max(1, (count / most) * 100) : 0}%` }} />
                            </span>
                            <span className="w-14 shrink-0">{count === null ? "—" : number(count)}</span>
                          </span>
                        </TableCell>
                        <TableCell className="w-px text-right whitespace-nowrap">
                          <Button variant="outline" size="sm" className="max-sm:w-7 max-sm:px-0" asChild>
                            <Link
                              aria-label="Open asset"
                              href={entityHref({ kind: "asset", id })}
                              onClick={() =>
                                personal.remember(query, { kind: "asset", id })
                              }
                            >
                              <span className="hidden sm:inline">Open asset</span>
                              <ArrowRight16Regular data-icon="inline-end" />
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            <RecordContinuation
              read={read}
              count={assets.length}
              label="assets"
            />
          </CardContent>
        </Card>
      ) : ref || labelled.length ? null : (
        <Sheet index={2}>
          {federation ? (
            <div data-slot="federation-notice" className="space-y-3 p-4 text-sm text-secondary">
              {federationState
                ? <FederationResult state={federationState} linkAccount />
                : <p>Resolve <bdi className="break-all font-mono text-heading">{federation.q}</bdi> through Orion and the address&apos;s federation service.</p>}
            </div>
          ) : (
            <RecordEmpty
              filtered={Boolean(query)}
              icon={query ? undefined : <Search16Regular />}
              title={
                query
                  ? "No supported identifier recognized"
                  : "Start an investigation"
              }
              description="Use a transaction hash, G… account, C… contract, ledger number, operation ID, CODE:ISSUER, pool:hash, or a directory label."
            />
          )}
        </Sheet>
      )}
      {!!labelled.length && (
        <Card role="region" aria-label="Directory label matches">
          <CardHeader>
            <CardTitle>Labels matching {query}</CardTitle>
            <CardDescription>
              From the StellarChain Directory. A label is not an endorsement; unverified labels say so.
              {labels.total > labelled.length && ` Showing the first ${labelled.length} of ${number(labels.total)} matches.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col">
              {labelled.map((entry, index) => (
                <li key={entry.id} className={`flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 ${index ? "border-t-[0.5px] border-split" : ""}`}>
                  <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-heading" title={directoryDescription(entry)}>
                    <KindGlyph kind={entry.type === "contract" ? "contract" : "account"} className="size-6 [&_svg]:size-3.5" />
                    <span className="truncate">{entry.label}</span>
                    <DirectoryMark entry={entry} />
                  </span>
                  <span className="flex min-w-0 items-center gap-3 text-xs text-secondary">
                    <span>{directoryVerificationText(entry.verification)}</span>
                    <span onClickCapture={() => personal.remember(query, { kind: entry.type === "contract" ? "contract" : "account", id: entry.id })}>
                      <Address id={entry.id} label={false} />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
