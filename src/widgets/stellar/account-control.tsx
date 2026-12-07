"use client";

import { ShieldKeyhole20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { fraction, META, StatusPill, type Tone, Track } from "./_parts";

/** Stellar · small. Who controls the account: one key, several, or nobody. The track sets the signers' combined weight against what a high-threshold action needs. */
export function AccountControlWidget({ index, active, total, high, masterAlone }: { index?: number; active: number; total: number; /** Null when the response did not carry the high threshold. */ high: number | null; masterAlone: boolean }) {
  // No signer weight locks the account under any threshold. Otherwise a threshold that was not reported is not zero: who can act is unknown.
  const unknown = high === null && total > 0;
  const locked = total === 0 || (high !== null && total < high);
  const multisig = active > 1;
  const tone: Tone = unknown ? "neutral" : locked ? "red" : multisig ? "green" : "blue";
  const tint = unknown ? "var(--ios-orange)" : locked ? "var(--ios-red)" : multisig ? "var(--ios-green)" : "var(--ios-blue)";
  const cover = high === null ? null : high > 0 ? Math.min(100, (total / high) * 100) : 100;
  const detail = unknown ? "The high threshold was not reported, so who can act is not known."
    : high === null ? "Signers hold no weight, so nothing can be signed. Signers and flags are frozen."
      : locked ? `Signers hold ${number(total)} weight; a high-threshold action needs ${number(high)}. Signers and flags are frozen.`
        : multisig ? `${active} signers hold ${number(total)} weight. ${masterAlone ? "The master key can act alone." : "No key can act alone."}`
          : "One key controls every action.";
  return (
    <Widget size="small" index={index}>
      <div role="status" className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader icon={<ShieldKeyhole20Filled />} tint={tint} title="Control" subtitle="Who can act" />
        <p className="mt-2.5 text-[22px] leading-none font-semibold tracking-tight text-heading">{unknown ? "Not reported" : locked ? "Locked" : multisig ? "Multisig" : "Single signer"}</p>
        {/* Three lines hold every variant at a cell's narrowest; the track below states the same weights as figures. */}
        <p className={`${META} mt-1.5 line-clamp-3 whitespace-normal`}>{detail}</p>
        <div className="mt-auto flex flex-col gap-1.5">
          <Track share={fraction(cover)} tint={locked ? "var(--ios-red)" : unknown ? "var(--ios-orange)" : "var(--ios-green)"} index={index} />
          <div className="flex items-center justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
            <span className="whitespace-nowrap" title="Combined signer weight, and the weight a high-threshold action needs">
              {number(total)} of {high === null ? "—" : number(high)} needed
            </span>
            <StatusPill tone={tone} className="h-4 px-1.5 text-[9px]">
              {unknown ? "Unknown" : locked ? "Frozen" : "Operable"}
            </StatusPill>
          </div>
        </div>
      </div>
    </Widget>
  );
}
