"use client";

import { ErrorCircle20Filled, Wrench16Regular } from "@fluentui/react-icons";
import Link from "next/link";
import { Address } from "@/components/explorer/address";
import { CopyButton } from "@/components/explorer/entity-controls";
import type { SorobanErrorKind, SorobanFailure } from "@/lib/soroban-execution";
import { counted } from "@/lib/stellar-model";
import { transactionResultOperationType, type transactionOperationRows } from "@/lib/transaction-detail-model";
import { traceSteps, type FailureDiagnosis, type FailureStep } from "@/lib/transaction-failure";
import { transactionOperationType } from "@/lib/transaction-records";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { StatusPill } from "./_parts";

type OperationRows = ReturnType<typeof transactionOperationRows>;

const LINK = "rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue";
/** Results the cell has room for under the diagnosis; the operations sheet lists every one. */
const MAX_STEPS = 2;

const KIND_NOTE: Partial<Record<SorobanErrorKind, (code: string) => string>> = {
  Contract: code => `The contract defines what ${code} means.`,
  Auth: () => "A required authorization was missing or invalid.",
  Budget: () => "The call ran out of its CPU or memory budget.",
  WasmVm: () => "The contract’s code stopped abnormally.",
};

/** The operation record a result belongs to, when its position and action match. */
function matchedRow(step: FailureStep, rows: OperationRows) {
  return rows.find(({ position, result }) => position === step.index && result === step.code);
}

function stepType(step: FailureStep, rows: OperationRows) {
  const type = matchedRow(step, rows)?.op.type ?? transactionResultOperationType(step.action);
  return type ? transactionOperationType(type).label : null;
}

function StepLabel({ step, rows, strong }: { step: FailureStep; rows: OperationRows; strong: boolean }) {
  const row = matchedRow(step, rows), type = stepType(step, rows);
  // The position leads for assistive technology; sighted readers have the number badge.
  const body = type ? <><span className="sr-only">Operation {step.index} · </span>{type}</> : `Operation ${step.index}`;
  const className = cn("min-w-0 truncate text-[13px] text-heading", strong ? "font-semibold" : "font-medium");
  return row ? <Link href={`/operations/${row.op.id}`} prefetch={false} className={cn(className, LINK)}>{body}</Link> : <span className={className}>{body}</span>;
}

function ContractError({ failure }: { failure: SorobanFailure }) {
  const note = KIND_NOTE[failure.kind]?.(failure.code);
  const call = `Error(${failure.kind}, ${failure.code})${failure.functionName ? ` in ${failure.functionName}()` : ""}`;
  const message = failure.message && `“${failure.message}”${failure.args.length ? ` · ${failure.args.join(", ")}` : ""}`;
  // Every line truncates, so the cell's fixed height holds for any function name or message.
  return (
    <div data-slot="contract-error" className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-fill-quaternary px-3 py-2 text-[12px] leading-[18px]">
      <p className="truncate" title={call}>
        <code className="font-semibold text-heading">Error({failure.kind}, {failure.code})</code>
        {failure.functionName && <span className="text-secondary"> in <code className="text-contract">{failure.functionName}()</code></span>}
      </p>
      {(failure.contract || message) && (
        <div className="flex min-w-0 items-center gap-1.5 text-secondary">
          {failure.contract && <span className="inline-flex shrink-0 items-center gap-1">by <Address id={failure.contract} /></span>}
          {message && <p className="min-w-0 truncate font-mono text-[11px]" title={message}>{message}</p>}
        </div>
      )}
      {note && <p className="truncate text-[11px] text-tertiary @max-[299px]:hidden" title={note}>{note}</p>}
    </div>
  );
}

function emptyTrace(diagnosis: FailureDiagnosis, count: number) {
  if (diagnosis.scope === "transaction") return `The network rejected the transaction as a whole, so none of its ${counted(count, "operation")} ran.`;
  if (diagnosis.scope === "unattributed") return diagnosis.resultCount === count
    ? "None of the operation results is marked as failed."
    : `The result holds ${counted(diagnosis.resultCount, "operation result")} for ${counted(count, "operation")}, so no single operation is named.`;
  return "Operation results are unavailable.";
}

function footer(diagnosis: FailureDiagnosis) {
  if (diagnosis.scope === "unreadable") return "The result XDR is missing or could not be decoded.";
  // The fee is the Fee cell's to state: it is charged either way.
  return diagnosis.sequenceUsed ? "Nothing committed. The sequence number was used, so a retry needs a new transaction." : "Nothing committed.";
}

/**
 * Stellar · large. Why a failed transaction failed: the first failure in plain
 * English with its exact result code and what to change, the error a Soroban
 * contract raised, and two recorded operation results in order, failures
 * first, so a failure that follows an earlier one, or a success that was
 * rolled back, reads as such. The operations sheet lists every result.
 */
export function TxFailureWidget({ index, diagnosis, operationCount, rows, className }: {
  index?: number;
  diagnosis: FailureDiagnosis;
  operationCount: number;
  /** Operation records matched to result positions, for names and links. */
  rows: OperationRows;
  className?: string;
}) {
  const { first, steps, code, fix, contract, scope } = diagnosis;
  const inner = diagnosis.feeBump ? " · inner transaction" : "";
  const subtitle = scope === "operation" && first
    ? `Operation ${first.index} of ${operationCount}${stepType(first, rows) ? ` · ${stepType(first, rows)}` : ""}${inner}`
    : scope === "transaction" ? `Before any operation ran${inner}`
      : scope === "unattributed" ? "Operation results could not be matched" : "No readable result";
  const shown = traceSteps(steps, MAX_STEPS);
  const text = footer(diagnosis);
  return (
    <Widget size="large" index={index} label="Why it failed" className={className}>
      <WidgetHeader
        icon={<ErrorCircle20Filled />}
        tint="var(--ios-red)"
        title={<h2 id="transaction-failure-title" className="truncate">Why it failed</h2>}
        subtitle={subtitle}
        extra={scope === "operation" && operationCount > 1 ? <StatusPill tone="red" className="@max-[419px]:hidden">{diagnosis.failedCount} of {operationCount} failed</StatusPill> : undefined}
      />
      <div className="@container mt-3 flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          {/* Beside a contract's error the reason is generic, so it gives up a line. */}
          <p data-slot="failure-reason" className={cn("text-[17px] leading-[23px] font-semibold tracking-tight text-pretty text-heading @min-[480px]:text-[20px] @min-[480px]:leading-[26px]", contract ? "line-clamp-2" : "line-clamp-3")}>{diagnosis.reason}</p>
          {code && (
            <span className="inline-flex max-w-full min-w-0 items-center gap-1 self-start">
              <code data-slot="failure-code" title={code} className="min-w-0 truncate rounded-md bg-ios-red/10 px-1.5 py-0.5 font-mono text-[12px] text-ios-red">{code}</code>
              <CopyButton value={code} label="Copy result code" subtle />
            </span>
          )}
          {fix && (
            <p data-slot="failure-fix" className="flex min-w-0 gap-1.5 text-[13px] leading-5 text-secondary">
              <Wrench16Regular aria-hidden className="mt-0.5 size-4 shrink-0 text-tertiary" />
              <span className="line-clamp-2"><span className="font-medium text-heading">To fix: </span>{fix}</span>
            </p>
          )}
          {contract && <ContractError failure={contract} />}
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col border-t-[0.5px] border-split pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 id="transaction-failure-steps" className="text-[11px] font-medium tracking-wide text-tertiary uppercase">Operation results</h3>
            {steps.length > 0 && (
              <a href="#operations" className="inline-flex h-6 shrink-0 items-center rounded-full bg-fill-tertiary px-2.5 text-[11px] font-semibold text-secondary outline-none hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue">
                All {operationCount}
              </a>
            )}
          </div>
          {shown.length ? (
            <ol aria-labelledby="transaction-failure-steps" className="mt-1 min-h-0">
              {shown.map(step => (
                <li key={step.index} data-failed={step.failed} className="flex min-w-0 items-start gap-2 border-t-[0.5px] border-split py-1.5 first:border-t-0 last:pb-0">
                  <span aria-hidden className={cn("mt-px grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold tabular", step.failed ? "bg-ios-red/15 text-ios-red" : "bg-fill-tertiary text-secondary")}>
                    {step.index}
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <StepLabel step={step} rows={rows} strong={step === first} />
                      {step.failed ? (
                        <code title={step.code} className="ml-auto min-w-0 shrink truncate text-right font-mono text-[11px] text-ios-red">
                          <span className="sr-only">failed with </span>{step.code}
                        </code>
                      ) : (
                        <span className="ml-auto shrink-0 text-[11px] text-tertiary">Succeeded · rolled back</span>
                      )}
                    </div>
                    {step.failed && step !== first && step.reason && <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-secondary">{step.reason}</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-1 text-[12px] leading-[17px] text-pretty text-secondary">{emptyTrace(diagnosis, operationCount)}</p>
          )}
        </div>
        {/* Wraps instead of truncating: the retry consequence comes last. */}
        <p className="line-clamp-2 text-[11px] leading-4 text-pretty text-tertiary" title={text}>{text}</p>
      </div>
    </Widget>
  );
}
