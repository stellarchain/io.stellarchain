"use client";

import { CodeBlock20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, StatusPill } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const TINTS = ["var(--ios-purple)", "var(--ios-indigo)", "var(--ios-blue)", "var(--ios-teal)", "var(--ios-mint)", "var(--ios-pink)"];

/** Stellar · medium. The deployed code: its WASM hash drawn as a fingerprint strip (one cell per byte pair), the byte size, and the ways into the code. `actions` are the page's own links; `reference` is a contract this one stores a pointer to. */
export function ContractArtifactWidget({
  index,
  wasmHash,
  size,
  asset,
  copy,
  actions,
  reference,
}: {
  index?: number;
  wasmHash?: string;
  size?: number;
  asset: boolean;
  /** The copy control for the hash. */
  copy?: ReactNode;
  actions: ReactNode;
  reference?: ReactNode;
}) {
  const hex = wasmHash && /^[0-9a-f]+$/i.test(wasmHash) ? wasmHash : null;
  // One cell per two bytes: height and colour come from the hash itself.
  const cells = hex ? Array.from({ length: Math.min(16, Math.floor(hex.length / 4)) }, (_, i) => parseInt(hex.slice(i * 4, i * 4 + 4), 16)) : [];
  return (
    <Widget size="medium" index={index} label="Deployed code">
      <WidgetHeader
        icon={<CodeBlock20Filled />}
        tint="var(--ios-indigo)"
        title="Code"
        subtitle={asset ? "Built-in asset implementation" : "Deployed WASM hash"}
        extra={<StatusPill tone="neutral">{asset ? "Built in" : typeof size === "number" ? number(size) + " bytes" : "Size unavailable"}</StatusPill>}
      />
      <div className="mt-2 flex min-w-0 items-center gap-2">
        <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-heading" title={wasmHash}>
          {wasmHash || (asset ? "Built-in asset implementation" : "Code hash unavailable")}
        </code>
        {copy}
      </div>
      {cells.length > 0 && (
        <div className={`mt-1.5 flex h-3 items-end gap-[3px] ${TIGHT_HIDE}`} aria-hidden>
          {cells.map((cell, i) => (
            <motion.span
              key={i}
              className="min-w-0 flex-1 origin-bottom rounded-[2px]"
              style={{ height: `${35 + (cell % 66)}%`, background: TINTS[cell % TINTS.length], opacity: 0.85 }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ delay: entranceDelay(index) + i * 0.015, type: "spring", stiffness: 260, damping: 26 }}
            />
          ))}
        </div>
      )}
      {reference && <div className={`mt-1.5 flex min-w-0 items-center gap-1.5 text-[11px] text-tertiary ${TIGHT_HIDE}`}>{reference}</div>}
      <div className="mt-auto flex flex-wrap items-center gap-1.5">{actions}</div>
    </Widget>
  );
}
