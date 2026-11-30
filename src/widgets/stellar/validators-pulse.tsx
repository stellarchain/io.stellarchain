"use client";

import { HeartPulse20Filled } from "@fluentui/react-icons";
import { NavigationLink } from "@/components/explorer/navigation-link";
import type { ConnectionStatus } from "@/lib/live-status";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { useSteadyStatus } from "@/hooks/use-steady-status";
import type { LeaderBoard } from "@/lib/validators";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, StatusPill, type Tone, UNIT } from "./_parts";
import { ledgerNumber, shortKey, spanText, ValidatorDot } from "./validators-parts";

const STATUS: Record<string, { label: string; tone: Tone }> = {
  live: { label: "Live", tone: "green" },
  connecting: { label: "Connecting", tone: "neutral" },
  reconnecting: { label: "Reconnecting", tone: "yellow" },
  offline: { label: "Offline", tone: "red" },
  paused: { label: "Paused", tone: "neutral" },
};

/**
 * Stellar · large. Consensus as the ledger headers show it: how many of the
 * known validators led a ledger in the window, each organisation with a dot
 * per validator and its count of ledgers led, then the newest ledger and who
 * led it. Leading shows a validator is taking part; leading none is shown as
 * an orange ring, never as offline.
 */
export function ValidatorsPulseWidget({ index, board, loading, status, paused }: { index?: number; board: LeaderBoard; loading: boolean; status: ConnectionStatus; paused: boolean }) {
  const steady = useSteadyStatus(status);
  const pill = STATUS[paused ? "paused" : steady] ?? STATUS.connecting;
  const { newest, oldest } = board;
  const leader = newest?.leader ?? null;
  const leading = board.organisations.find((organisation) => organisation.validators.some((validator) => validator.key === leader));
  const leaderName = leader ? (leading?.validators.find((validator) => validator.key === leader)?.name ?? shortKey(leader)) : null;
  const quiet = board.validators - board.leading;
  // No headers read: nothing was counted, so no count is shown.
  const uncounted = !loading && board.ledgers === 0;
  return (
    <Widget size="large" index={index} label="Consensus">
      <WidgetHeader
        icon={<HeartPulse20Filled />}
        tint="var(--ios-green)"
        title="Consensus"
        subtitle="Read from ledger headers"
        extra={
          <StatusPill tone={pill.tone} live={steady === "live" && !paused}>
            {pill.label}
          </StatusPill>
        }
      />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {loading ? <Placeholder className="h-7 w-20" /> : uncounted ? (
          <span className={HERO}>—</span>
        ) : (
          // The digits roll inside a shadow root; the count is also on the wrapper for tests and tools.
          <span data-slot="validators-leading" data-value={board.leading}>
            <AnimatedNumber value={board.leading} className={HERO} />
          </span>
        )}
        <span className={`${UNIT} whitespace-nowrap`}>
          of {board.validators} validators led
        </span>
      </div>
      <p className={META}>
        {loading
          ? "Reading the last ledger headers"
          : newest && oldest
            ? `a ledger in the last ${board.ledgers} · ${spanText(newest.closeMs - oldest.closeMs)}${quiet ? ` · ${quiet} led none` : ""}`
            : "No ledger headers read"}
      </p>
      <ul className="mt-2 grid min-h-0 flex-1 grid-flow-col grid-cols-2 gap-x-4 border-t-[0.5px] border-split" style={{ gridTemplateRows: `repeat(${Math.max(1, Math.ceil(board.organisations.length / 2))}, minmax(0, 1fr))` }} aria-label={IS_MAINNET ? "Organisations and their validators" : "Observed validator keys"}>
        {board.organisations.map((organisation) => {
          const led = organisation.validators.filter((validator) => validator.led > 0).length;
          return (
            <li key={organisation.id} className="flex min-h-0 min-w-0 items-center gap-2 border-b-[0.5px] border-split text-[12px] leading-4" data-organisation={organisation.id}>
              <span className={`min-w-0 flex-1 truncate font-medium ${organisation.listed ? "text-heading" : "text-ios-orange"}`} title={organisation.name}>
                {organisation.listed || !IS_MAINNET ? organisation.name : "Not listed"}
              </span>
              <span className="flex shrink-0 items-center gap-1" aria-hidden>
                {organisation.validators.map((validator) => (
                  <ValidatorDot key={validator.key} state={validator.state} newest={validator.key === leader} />
                ))}
              </span>
              <span className="w-5 shrink-0 text-right text-secondary tabular" aria-hidden>
                {loading ? "" : uncounted ? "—" : organisation.led}
              </span>
              <span className="sr-only">{uncounted || loading ? `: ${organisation.validators.length} validators, nothing counted` : `: ${led} of ${organisation.validators.length} validators led, ${organisation.led} ledgers`}</span>
            </li>
          );
        })}
      </ul>
      <dl className="mt-2 flex flex-col gap-1 text-[12px] leading-4">
        <div className="flex items-center justify-between gap-3">
          <dt className="shrink-0 text-tertiary">Newest ledger</dt>
          <dd className="min-w-0 truncate tabular">
            {newest ? (
              <NavigationLink href={`/ledgers/${newest.sequence}`} className="rounded-sm font-medium text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                {ledgerNumber(newest.sequence)}
              </NavigationLink>
            ) : (
              <span className="text-tertiary">—</span>
            )}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="flex shrink-0 items-center gap-1.5 text-tertiary">
            <ValidatorDot state="led" newest />
            Led by
          </dt>
          <dd className="min-w-0 truncate font-medium text-heading" title={leader ?? undefined}>
            {leaderName ? (
              <>
                {leaderName}
                {leading?.listed && <span className="font-normal text-tertiary"> · {leading.name}</span>}
              </>
            ) : (
              <span className="font-normal text-tertiary">{newest ? "No validator named" : "—"}</span>
            )}
          </dd>
        </div>
      </dl>
    </Widget>
  );
}
