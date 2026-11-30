"use client";

import { Suspense, useMemo } from "react";
import { ServerCrash } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useDirectory } from "@/hooks/use-directory";
import { useLeaderWindow } from "@/hooks/use-leader-window";
import { DIRECTORY_NOTICE, directoryVerified } from "@/lib/directory";
import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { ACTIVE_QUORUM_REGISTRY } from "@/lib/quorum-registry";
import { closeRhythm, leaderBoard, searchOrganisations, searchValidatorKeys, type DirectoryName, type LeaderBoard } from "@/lib/validators";
import { NetworkUpgradesWidget } from "@/widgets/stellar/network-upgrades";
import { ValidatorsHostingPreviewWidget } from "@/widgets/stellar/validators-hosting-preview";
import { ValidatorsLatestWidget } from "@/widgets/stellar/validators-latest";
import { ValidatorsParticipationWidget } from "@/widgets/stellar/validators-participation";
import { ledgerNumber } from "@/widgets/stellar/validators-parts";
import { ValidatorsPulseWidget } from "@/widgets/stellar/validators-pulse";
import { ValidatorsRhythmWidget } from "@/widgets/stellar/validators-rhythm";
import { ValidatorsRollWidget } from "@/widgets/stellar/validators-roll";
import { ValidatorsSoftwareWidget } from "@/widgets/stellar/validators-software";
import { ValidatorsToleranceWidget } from "@/widgets/stellar/validators-tolerance";
import { useAccountQuery } from "./account-query";
import { PageTitle, QueryError } from "./discovery-ui";
import { ListSearch, ListToolbar } from "./list-toolbar";
import { RecordEmpty } from "./record-feed";
import { useStellar } from "./stellar-provider";
import { ValidatorsTable } from "./validators-table";

const NO_NAMES: ReadonlyMap<string, DirectoryName> = new Map();
const external = "rounded-sm text-secondary underline underline-offset-4 outline-none hover:text-heading focus-visible:ring-2 focus-visible:ring-ring";
const reviewed = ACTIVE_QUORUM_REGISTRY && new Date(ACTIVE_QUORUM_REGISTRY.reviewedAt + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const browserTitle = ACTIVE_QUORUM_REGISTRY ? "Organisations and validators" : "Observed validator keys";

/**
 * Stellar's validators, read from the chain: every ledger header names the
 * validator whose proposed value the network closed on, so the last two
 * hundred headers show who is taking part and how regularly ledgers close.
 * Which organisation runs a key comes from a reviewed copy of the published
 * configuration, names from the Directory. A second board shows Orion's
 * observed participation, software, quorum and upgrades alongside the
 * Directory hosting preview.
 */
export function ValidatorsPage() {
  const { ledgers, status, paused, now } = useStellar();
  const leaders = useLeaderWindow(ledgers);
  const directory = useDirectory();
  const names = useMemo(() => (directory.index ? new Map(directory.index.validators.map((row): [string, DirectoryName] => [row.address, { label: row.label ?? null, verified: directoryVerified(row.verification) }])) : NO_NAMES), [directory.index]);
  const board = useMemo(() => leaderBoard(leaders.records, ACTIVE_QUORUM_REGISTRY, names), [leaders.records, names]);
  const rhythm = useMemo(() => closeRhythm(leaders.records), [leaders.records]);
  return (
    <div className="explorer-page">
      <PageTitle accent="who closes the ledger" description="Every ledger header names the validator whose proposed value the network closed on. This page reads the last 200 headers live from Orion: who led, how evenly, and how regularly ledgers close.">
        Validators
      </PageTitle>
      {leaders.error && <QueryError error={leaders.error} retry={leaders.retry} />}
      <div className="shelf-grid" role="region" aria-label="Consensus now">
        <div className="bento">
          <ValidatorsRollWidget index={0} board={board} records={leaders.records} loading={leaders.loading} />
          <ValidatorsPulseWidget index={1} board={board} loading={leaders.loading} status={status} paused={paused} />
          <ValidatorsRhythmWidget index={2} rhythm={rhythm} loading={leaders.loading} />
          {ACTIVE_QUORUM_REGISTRY && <ValidatorsToleranceWidget index={3} />}
          <ValidatorsLatestWidget index={4} board={board} records={leaders.records} loading={leaders.loading} />
        </div>
      </div>
      <Suspense fallback={<div className="surface-widget h-72" role="status" aria-label="Loading validators" />}>
        <ValidatorsBrowser board={board} loading={leaders.loading} failed={!!leaders.error} />
      </Suspense>
      <header className="flex flex-col gap-1 pt-2">
        <h2 id="validators-ahead" className="text-[1.0625rem] font-semibold tracking-tight text-heading">
          Beyond the ledger headers
        </h2>
      </header>
      <div className="shelf-grid" role="region" aria-labelledby="validators-ahead">
        <div className="bento">
          <ValidatorsParticipationWidget index={0} now={now} names={names} />
          <ValidatorsSoftwareWidget index={1} names={names} />
          <NetworkUpgradesWidget index={2} />
          {ACTIVE_QUORUM_REGISTRY && <ValidatorsHostingPreviewWidget index={3} />}
        </div>
      </div>
    </div>
  );
}

function ValidatorsBrowser({ board, loading, failed }: { board: LeaderBoard; loading: boolean; failed: boolean }) {
  const { params, change } = useAccountQuery();
  const q = params.get("q") ?? "";
  const organisations = useMemo(() => ACTIVE_QUORUM_REGISTRY ? searchOrganisations(board.organisations, q) : [], [board.organisations, q]);
  const observed = useMemo(() => ACTIVE_QUORUM_REGISTRY ? undefined : searchValidatorKeys(board.organisations, q), [board.organisations, q]);
  const shown = observed?.length ?? organisations.reduce((sum, organisation) => sum + organisation.validators.length, 0);
  return (
    // The heading row above the sheet holds the search, as a tab row does; the card holds only the table.
    <section id="validators" role="region" aria-label={browserTitle} className="flex min-w-0 scroll-mt-20 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        {/* The same section heading as "Beyond the ledger headers" further down the page. */}
        <header className="flex min-w-0 max-w-3xl flex-1 basis-80 flex-col gap-1 pt-2">
          <h2 className="text-[1.0625rem] font-semibold tracking-tight text-heading">{browserTitle}</h2>
          <p className="text-sm leading-relaxed text-pretty whitespace-normal text-secondary">
            A validator leads a ledger when the network closes on the value it proposed; the header keeps its key. Leading shows a validator is taking part. Leading none in a window is not proof it is offline: it may still vote on every ledger.{" "}
            {ACTIVE_QUORUM_REGISTRY ? <>
              Organisations are grouped by a copy of{" "}
              <a href={ACTIVE_QUORUM_REGISTRY.source} target="_blank" rel="noreferrer" className={external}>
                Stellar&apos;s published validator configuration
              </a>{" "}
              reviewed {reviewed}; names come from the{" "}
              <a href={DIRECTORY_NOTICE} target="_blank" rel="noreferrer" className={external}>
                StellarChain Directory
              </a>
              .
            </> : <>Reviewed validator organisations are unavailable for {EXPLORER_NETWORK.label}.</>}
          </p>
        </header>
        <ListToolbar>
          <ListSearch label="Search validators" placeholder={ACTIVE_QUORUM_REGISTRY ? "Organisation, validator, key or host…" : "Validator key…"} value={q} onChange={(value) => change({ q: value || null })} className="sm:w-72" />
        </ListToolbar>
      </div>
      <Card className="min-w-0 gap-0 py-0">
      <CardContent className="px-0">
        {board.unlistedLedgers > 0 && (
          <p role="status" className="border-b border-hairline bg-ios-orange/10 px-4 py-2.5 text-xs leading-relaxed text-ios-orange" data-slot="validators-unlisted">
            {board.unlistedLedgers} of the last {board.ledgers} ledgers were led by keys that are not in the reviewed configuration, so it may be out of date. Those keys are listed last, without an organisation.
          </p>
        )}
        {loading ? (
          <div role="status" aria-label="Loading validators" className="flex flex-col gap-2 p-4">
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <Skeleton key={row} className="h-9 w-full" />
            ))}
          </div>
        ) : organisations.length || observed?.length ? (
          <ValidatorsTable
            board={board}
            organisations={organisations}
            observed={observed}
            searching={!!q.trim()}
            status={
              <>
                <span className="tabular-nums" data-slot="validators-count">
                  {ACTIVE_QUORUM_REGISTRY && <>{organisations.length}{q.trim() ? ` of ${board.organisations.length}` : ""} {board.organisations.length === 1 ? "organisation" : "organisations"} · </>}
                  {shown} validators{q.trim() ? ` · matching “${q.trim()}”` : ""}
                </span>
                {board.newest && board.oldest ? (
                  <span className="tabular-nums">
                    Ledgers {ledgerNumber(board.oldest.sequence)} to {ledgerNumber(board.newest.sequence)}
                  </span>
                ) : (
                  <span>{failed ? "Ledger headers unavailable: nothing is counted" : "No ledgers counted yet"}</span>
                )}
              </>
            }
          />
        ) : (
          <RecordEmpty
            filtered
            icon={<ServerCrash />}
            title="No validator matches"
            description={!ACTIVE_QUORUM_REGISTRY && !q.trim() ? "No validator keys were observed in the loaded ledger headers." : `No ${ACTIVE_QUORUM_REGISTRY ? "organisation, validator, key or host" : "validator key"} matches “${q.trim()}”.`}
            action={
              <button type="button" onClick={() => change({ q: null })} className="rounded-sm text-sm font-medium text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                Clear the search
              </button>
            }
          />
        )}
      </CardContent>
    </Card>
    </section>
  );
}
