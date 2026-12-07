"use client";

import { Star20Filled } from "@fluentui/react-icons";
import { InfoLabel } from "@/components/explorer/discovery-ui";
import { formatAccountBalance } from "@/lib/account-balances";
import type { BalanceEntry } from "@/lib/entity-breakdown";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ACCOUNT_HERO_ROW, COMPACT, PLAIN_HERO_ROW } from "./_accounts-parts";
import { fraction, HERO, META, Track, UNIT } from "./_parts";

/** Stellar · small. The account's XLM balance over a track that splits it into what is available and what the minimum reserve holds. */
export function AccountXlmWidget({
  index,
  native,
  position,
}: {
  index?: number;
  native?: BalanceEntry;
  position: { reserve: string | null; available: string | null; availablePercent: number | null };
}) {
  const balance = native && /^\d+(\.\d+)?$/.test(native.balance) ? Number(native.balance) : null;
  const exact = formatAccountBalance(native?.balance);
  return (
    <Widget size="small" index={index} label="XLM balance">
      <WidgetHeader
        icon={<Star20Filled />}
        tint="var(--ios-yellow)"
        title="Balance"
        subtitle="XLM on-chain"
        extra={
          <InfoLabel
            label="Available XLM"
            info={
              "XLM balance minus the minimum reserve and selling liabilities. Reserve includes account subentries and sponsorship, using the latest observed ledger’s base reserve. Selling liabilities: " +
              formatAccountBalance(native?.selling_liabilities ?? "0") +
              " XLM. Transaction fees are additional."
            }
          >
            {null}
          </InfoLabel>
        }
      />
      <div className={balance === null ? PLAIN_HERO_ROW : ACCOUNT_HERO_ROW} title={native ? native.balance + " XLM" : undefined}>
        {balance === null ? <span className={HERO}>—</span> : balance < 1e6 ? <AnimatedNumber value={balance} format={{ maximumFractionDigits: 2 }} className={HERO} /> : <AnimatedNumber value={balance} format={COMPACT} className={HERO} />}
        <span className={UNIT}>XLM</span>
      </div>
      <p className={META} title={position.available !== null ? position.available + " XLM available" : undefined}>
        {position.available !== null ? `${formatAccountBalance(position.available)} available` : exact === "—" ? "No native balance" : exact}
      </p>
      <div className="mt-auto flex flex-col gap-1.5">
        <Track
          share={fraction(position.availablePercent)}
          tint="var(--ios-green)"
          index={index}
          label="Available XLM share"
          valueText={
            position.availablePercent === null
              ? undefined
              : position.availablePercent + "% available; " + formatAccountBalance(position.available) + " XLM available; " + formatAccountBalance(position.reserve) + " XLM minimum reserve"
          }
        />
        <div className="flex justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
          <span>{position.availablePercent === null ? "Availability unknown" : `${position.availablePercent}% free`}</span>
          <span className="truncate" title="Minimum XLM reserve">
            {position.reserve !== null ? "Reserve " + formatAccountBalance(position.reserve) : "Reserve unavailable"}
          </span>
        </div>
      </div>
    </Widget>
  );
}
