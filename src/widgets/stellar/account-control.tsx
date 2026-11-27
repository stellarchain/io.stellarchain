"use client";

import { ShieldKeyhole20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Track } from "./_accounts-parts";
import { META, StatusPill, type Tone } from "./_parts";

/** Stellar · small. Who controls the account: one key, several, or nobody. The track sets the signers' combined weight against what a high-threshold action needs. */
export function AccountControlWidget({ index, active, total, high, masterAlone }: { index?: number; active: number; total: number; high: number; masterAlone: boolean }) {
  const locked = total === 0 || total < high;
  const multisig = active > 1;
  const tone: Tone = locked ? "red" : multisig ? "green" : "blue";
  const cover = high > 0 ? Math.min(100, (total / high) * 100) : 100;
  return (
    <Widget size="small" index={index}>
      <div role="status" className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader icon={<ShieldKeyhole20Filled />} tint={locked ? "var(--ios-red)" : multisig ? "var(--ios-green)" : "var(--ios-blue)"} title="Control" subtitle="Who can act" />
        <p className="mt-2.5 text-[22px] leading-none font-semibold tracking-tight text-heading">{locked ? "Locked" : multisig ? "Multisig" : "Single signer"}</p>
        {/* Three lines hold every variant at a cell's narrowest; the track below states the same weights as figures. */}
        <p className={`${META} mt-1.5 line-clamp-3 whitespace-normal`}>
          {locked
            ? `Signers hold ${number(total)} weight; a high-threshold action needs ${number(high)}. Signers and flags are frozen.`
            : multisig
              ? `${active} signers hold ${number(total)} weight. ${masterAlone ? "The master key can act alone." : "No key can act alone."}`
              : "One key controls every action."}
        </p>
        <div className="mt-auto flex flex-col gap-1.5">
          <Track value={cover} tint={locked ? "var(--ios-red)" : "var(--ios-green)"} index={index} />
          <div className="flex items-center justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
            <span className="whitespace-nowrap" title="Combined signer weight, and the weight a high-threshold action needs">
              {number(total)} of {number(high)} needed
            </span>
            <StatusPill tone={tone} className="h-4 px-1.5 text-[9px]">
              {locked ? "Frozen" : "Operable"}
            </StatusPill>
          </div>
        </div>
      </div>
    </Widget>
  );
}
