"use client";

import { BranchFork20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import type { ReactNode } from "react";
import { Address } from "@/components/explorer/address";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { formatAccountBalance } from "@/lib/account-balances";
import { accountOrigin, createdAgain, earliestRecord, sequenceLedger, type AccountOrigin, type LineageOperation } from "@/lib/account-lineage";
import type { Collection } from "@/lib/explorer-discovery";
import { isRateLimitMessage } from "@/lib/rate-limit-notice";
import { recordedOperationAfter } from "@/lib/recorded-operation-time";
import { number, shorten, utcDateTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { PLAIN_HERO_ROW } from "./_accounts-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";

/** Creations read: the account's own and up to three before it. Each is one small request, made after the one below it. */
const GENERATIONS = 4;
const DAY = 86400000;

const day = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
function age(at: string, now: number) {
  const days = Math.floor((now - Date.parse(at)) / DAY);
  if (!(now > 0) || !Number.isFinite(days) || days < 0) return null;
  if (days < 1) return "today";
  if (days < 60) return `${days} day${days === 1 ? "" : "s"} ago`;
  if (days < 730) return `${Math.floor(days / 30.44)} months ago`;
  return `${Math.floor(days / 365.25)} years ago`;
}

const LINK = "rounded-sm text-secondary outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue";
const INLINE = cn(LINK, "-my-[3px] inline-flex min-h-6 items-center");

/**
 * Stellar · large. Where an account came from: when it was created, by which
 * account, with how much XLM and in which transaction, read from the
 * account's earliest recorded operation; then the same for its creator, up to
 * four creations back. Nothing is inferred: when the earliest record is not a
 * creation the widget says so, and dates the account from the ledger its
 * sequence number starts at instead; when the sequence starts later than the
 * recorded creation it says the account was created again since; and a
 * creator whose own recorded creation is later than the account it funded
 * ends the chain.
 */
export function AccountOriginWidget({ index, id, sequence, now }: { index?: number; id: string; /** The account's sequence number; absent or zero for an account that no longer exists. */ sequence?: string; now: number }) {
  const own = useOrigin(id);
  const origin = own.origin;
  const started = sequenceLedger(sequence);
  // Without a recorded creation, the ledger the sequence starts from still dates the account.
  const ledger = useExplorerRead<{ closed_at?: string }>(origin?.status === "unavailable" && started ? "/ledgers/" + started : null, { refreshInterval: 0 });
  const created = origin?.status === "created" ? origin.at : ledger.data?.closed_at;
  const again = !!origin && createdAgain(origin, sequence);
  const pending = !origin ? !own.error : origin.status === "unavailable" && !!started && ledger.loading;
  return (
    <Widget size="large" index={index} label="Account origin">
      <WidgetHeader icon={<BranchFork20Filled />} tint="var(--ios-indigo)" title="Origin" subtitle="When this account was created, and by whom" />
      <div className={PLAIN_HERO_ROW}>
        {created ? (
          <>
            <time className={`${HERO} truncate`} dateTime={created} title={utcDateTime(created)}>
              {day(created)}
            </time>
            {age(created, now) && <span className={`${UNIT} shrink-0`}>{age(created, now)}</span>}
          </>
        ) : pending ? (
          <Placeholder className="h-7 w-40" />
        ) : (
          <span className={`${HERO} truncate`}>{origin ? "Not recorded" : "—"}</span>
        )}
      </div>
      <p className={META}>
        {origin?.status === "created"
          ? again
            ? `Earliest recorded creation · sequence now starts at #${number(started ?? 0)}`
            : started && origin.ledger
              ? `Creating operation in ledger #${number(origin.ledger)}${started === origin.ledger ? " · matches its sequence" : ""}`
              : "From its earliest recorded operation"
          : origin
            ? started
              ? `Close of ledger #${number(started)} · where its sequence starts`
              : "No creation in the recorded history"
            : own.error
              ? "Creation record unavailable"
              : "Reading the earliest operation"}
      </p>
      <ol className="mt-3 flex min-h-0 flex-1 flex-col" aria-label="Creation chain, newest first">
        <Generation read={own} depth={0} started={started} again={again} />
      </ol>
      {/* A creation chain fills the cell; without one there is room to say how the account was dated. */}
      {origin?.status === "unavailable" && <p className="pt-2 text-[11px] leading-[16px] text-tertiary">Read from the account&apos;s earliest recorded operation and its sequence number. Nothing is inferred beyond what they state.</p>}
    </Widget>
  );
}

interface OriginRead {
  origin: AccountOrigin | null;
  /** The earliest recorded operation, whatever it is. */
  earliest: ReturnType<typeof earliestRecord>;
  error?: string;
  retry: () => void;
}

/** The creation an account's earliest recorded operation states. Creations do not change, so it is read once. */
function useOrigin(id: string): OriginRead {
  const read = useExplorerRead<Collection<LineageOperation>>(`/accounts/${id}/operations?order=asc&limit=1`, { refreshInterval: 0 });
  const first = read.data?._embedded.records[0];
  return { origin: read.data ? accountOrigin(id, first) : null, earliest: earliestRecord(first), error: read.data ? undefined : read.error, retry: read.retry };
}

function Parent({ id, fundedAt, depth }: { id: string; /** When `id` funded the account below it in the chain. */ fundedAt: string; depth: number }) {
  return <Generation read={useOrigin(id)} depth={depth} fundedAt={fundedAt} />;
}

function Generation({
  read,
  depth,
  started,
  again,
  fundedAt,
}: {
  read: OriginRead;
  depth: number;
  /** First row only: the ledger the page account's sequence starts from, and whether that is after its recorded creation. */
  started?: number | null;
  again?: boolean;
  fundedAt?: string;
}) {
  const { origin, earliest, error, retry } = read;
  const own = depth === 0;
  if (!origin)
    return (
      <Row end>
        {error ? (
          <Note>
            {isRateLimitMessage(error) ? "Waiting for the rate limit; the read resumes on its own." : "The creation record could not be read. "}
            {!isRateLimitMessage(error) && (
              <button type="button" onClick={retry} className={cn(INLINE, "font-medium")}>
                Try again
              </button>
            )}
          </Note>
        ) : (
          <span className="flex flex-col gap-1.5" role="status" aria-label="Reading the creation record">
            <Placeholder className="h-4 w-44" />
            <Placeholder className="h-3 w-56 max-w-full" />
          </span>
        )}
      </Row>
    );
  if (origin.status === "unavailable")
    return (
      <>
        <Row end={!own || (!earliest && !started)}>
          <Title>{own ? "Creator not recorded" : "The chain ends here"}</Title>
          <Note>
            {origin.reason === "empty"
              ? own
                ? "No operation is recorded for this account."
                : "No operation is recorded for that creator."
              : origin.reason === "invalid-time"
                ? "The recorded creation time could not be verified."
                : own
                  ? "The earliest operation recorded for this account is not its creation, so no creator is named."
                  : "The earliest operation recorded for that creator is not its creation."}
          </Note>
        </Row>
        {own && earliest && (
          <Row end={!started}>
            <Title>Earliest recorded operation</Title>
            <span className={cn(META, "flex min-w-0 items-center gap-1")}>
              <span className="truncate">
                {earliest.type.replaceAll("_", " ")} · {day(earliest.at)} ·
              </span>
              <Link href={"/transactions/" + earliest.transaction} prefetch={false} title="The transaction of the earliest recorded operation" className={cn(INLINE, "shrink-0 font-mono")}>
                {shorten(earliest.transaction, 4)}
              </Link>
            </span>
          </Row>
        )}
        {own && started ? (
          <Row end>
            <Title>Created in ledger</Title>
            <span className={cn(META, "flex min-w-0 items-center gap-1")}>
              <Link href={"/ledgers/" + started} prefetch={false} className={cn(INLINE, "shrink-0")}>
                #{number(started)}
              </Link>
              <span className="truncate">· from its sequence number, unless bumped</span>
            </span>
          </Row>
        ) : null}
      </>
    );
  // A creator must exist before it funds anything: a creation recorded after that is of a later account at the same address.
  if (fundedAt && recordedOperationAfter(origin.at, fundedAt))
    return (
      <Row end>
        <Title>The chain ends here</Title>
        <Note>That creator&apos;s earliest recorded creation ({day(origin.at)}) is later than the creation above: the address was merged and created again since.</Note>
      </Row>
    );
  const more = depth + 1 < GENERATIONS;
  return (
    <>
      <Row creation>
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] leading-[18px] text-secondary">
          <span className="shrink-0">{own ? "Created by" : "which was created by"}</span>
          <Address id={origin.funder} />
        </span>
        <span className={cn(META, "flex min-w-0 items-center gap-1")}>
          <span className="truncate">
            {!own && day(origin.at) + " · "}with <span title={origin.startingBalance + " XLM"}>{formatAccountBalance(origin.startingBalance)} XLM</span> ·
          </span>
          <Link href={"/transactions/" + origin.transaction} prefetch={false} title="The transaction that created the account" className={cn(INLINE, "shrink-0 font-mono")}>
            {shorten(origin.transaction, 4)}
          </Link>
        </span>
      </Row>
      {own && again && started ? (
        <Row end>
          <Title>Created again, or sequence bumped</Title>
          <Note>
            Its sequence number starts at ledger{" "}
            <Link href={"/ledgers/" + started} prefetch={false} className={INLINE}>
              #{number(started)}
            </Link>
            , after the creation above, so who funded the account that exists now is not recorded here.
          </Note>
        </Row>
      ) : more ? (
        <Parent id={origin.funder} fundedAt={origin.at} depth={depth + 1} />
      ) : (
        <Row end>
          <Note>Earlier creators continue on that account&apos;s page.</Note>
        </Row>
      )}
    </>
  );
}

/** One step of the chain on a rail: a dot, and a line down to the next step. */
function Row({ creation, end, children }: { creation?: boolean; end?: boolean; children: ReactNode }) {
  return (
    <li className={cn("relative flex min-w-0 flex-col gap-0.5 pl-5", !end && "pb-2.5")}>
      {!end && <span className="absolute top-[14px] bottom-0 left-[3.5px] w-px bg-[var(--ant-color-split)]" aria-hidden />}
      <span className={cn("absolute top-[5px] left-0 size-2 rounded-full", creation ? "bg-ios-indigo" : "bg-[var(--ant-color-text-quaternary)]")} aria-hidden />
      {children}
    </li>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <span className="text-[12px] leading-[18px] font-medium text-heading">{children}</span>;
}

function Note({ children }: { children: ReactNode }) {
  return <span className="text-[12px] leading-[18px] text-tertiary">{children}</span>;
}
