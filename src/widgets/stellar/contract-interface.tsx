"use client";

import { Code20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import type { ContractFunction } from "@/lib/contract-detail";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, OpenLink } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const ROWS = 6;
// Rows that fit the large cell on the smallest phones.
const TIGHT_ROWS = 4;

/** Stellar · large. The contract's exposed functions as code rows: name, typed arguments and return type, coloured from the kit palette. Rows rise in order and open the function in the Interface section. */
export function ContractInterfaceWidget({ index, id, functions, asset }: { index?: number; id: string; functions: ContractFunction[]; asset: boolean }) {
  const rows = functions.slice(0, ROWS);
  const more = functions.length - rows.length;
  const href = "/contracts/" + id + "/functions";
  return (
    <Widget size="large" index={index} label="Contract interface">
      <WidgetHeader
        icon={<Code20Filled />}
        tint="var(--ios-purple)"
        title="Interface"
        subtitle={`${functions.length} exposed ${functions.length === 1 ? "function" : "functions"}`}
        extra={<OpenLink href={href} label="Open interface" />}
      />
      {rows.length ? (
        <>
          <ul className="mt-1.5 flex min-h-0 flex-1 flex-col">
            {rows.map((fn, i) => (
              <motion.li
                key={fn.name}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 300, damping: 34 }}
                className={cn("flex min-h-0 flex-1 flex-col justify-center", rows.length > 4 ? "max-h-[56px]" : "max-h-[72px]", i > 0 && "border-t-[0.5px] border-split", i >= TIGHT_ROWS && TIGHT_HIDE)}
              >
                <Link
                  href={href + "?fn_query=" + encodeURIComponent(fn.name)}
                  prefetch={false}
                  title={fn.name + "(" + (fn.args ?? []).map((arg) => arg.name + ": " + arg.type).join(", ") + ") → " + fn.return_type}
                  className="-mx-2 flex h-[44px] flex-col justify-center rounded-[10px] px-2 font-mono leading-tight outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ios-blue"
                >
                  <span className="truncate text-[12px]">
                    <span className="font-semibold text-ios-purple">{fn.name}</span>
                    <span className="text-tertiary">(</span>
                    {(fn.args ?? []).map((arg, at) => (
                      <span key={arg.name + at}>
                        {at > 0 && <span className="text-tertiary">, </span>}
                        <span className="text-heading">{arg.name}</span>
                        <span className="text-tertiary">: </span>
                        <span className="text-ios-teal">{arg.type}</span>
                      </span>
                    ))}
                    <span className="text-tertiary">)</span>
                  </span>
                  <span className="truncate text-[10px] text-tertiary">
                    → <span className="text-ios-orange">{fn.return_type}</span>
                  </span>
                </Link>
              </motion.li>
            ))}
          </ul>
          {/* A short interface leaves room: say what the signatures take and return. */}
          {rows.length <= 4 && (
            <dl className="grid grid-cols-3 gap-2 border-t-[0.5px] border-split pt-3 text-[11px] leading-tight">
              <div>
                <dd className="text-[17px] font-semibold tracking-tight text-heading tabular">{functions.length}</dd>
                <dt className="mt-0.5 text-tertiary">{functions.length === 1 ? "function" : "functions"}</dt>
              </div>
              <div>
                <dd className="text-[17px] font-semibold tracking-tight text-heading tabular">{functions.reduce((sum, fn) => sum + (fn.args?.length ?? 0), 0)}</dd>
                <dt className="mt-0.5 text-tertiary">arguments</dt>
              </div>
              <div className="min-w-0">
                <dd className="truncate font-mono text-[13px] leading-[22px] font-semibold text-ios-orange">{[...new Set(functions.map((fn) => fn.return_type))].slice(0, 3).join(" · ")}</dd>
                <dt className="mt-0.5 text-tertiary">return types</dt>
              </div>
            </dl>
          )}
          {(more > 0 || rows.length > TIGHT_ROWS) && (
            <Link href={href} prefetch={false} className={cn("mt-1 inline-flex min-h-6 w-fit items-center rounded-sm text-[11px] font-medium text-secondary outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue", more === 0 && "hidden @max-[340px]:inline-flex")}>
              <span className={TIGHT_HIDE}>+{more} more in Interface</span>
              {/* The smallest phone cell shows fewer rows, so more are behind the link. */}
              <span className="hidden @max-[340px]:inline">+{more + Math.max(0, rows.length - TIGHT_ROWS)} more in Interface</span>
            </Link>
          )}
        </>
      ) : (
        <p className="m-auto max-w-[28ch] text-center text-[12px] leading-[17px] text-tertiary">
          {asset ? "Stellar’s built-in asset contract. Its functions are the standard token interface." : "The source did not provide this contract’s interface."}
        </p>
      )}
    </Widget>
  );
}
