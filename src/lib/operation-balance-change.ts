type ReportedBalanceChange = Record<string, unknown> & { type: string };
type ReportedTransfer = ReportedBalanceChange & {
  type: "transfer";
  from: string;
  to: string;
  amount: string;
};

/** Admit only a recorded event shape. Each projection interprets its own fields. */
export function isReportedBalanceChange(value: unknown): value is ReportedBalanceChange {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && "type" in value && typeof value.type === "string" && value.type.length > 0;
}

/** An explicit transfer supplies both endpoints and the reported amount. */
export function isReportedTransfer(value: unknown): value is ReportedTransfer {
  return isReportedBalanceChange(value) && value.type === "transfer"
    && [value.from, value.to, value.amount].every(field => typeof field === "string" && field.length > 0);
}
