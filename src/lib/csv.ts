import { EXPLORER_NETWORK, ORION_ORIGIN } from "./orion-origin.mjs";

/**
 * CSV for downloads (RFC 4180 records, CRLF line ends).
 *
 * Three rules beyond the RFC, each for a reason:
 *
 * - **Exact numbers.** A `number` cell is written only when the value already
 *   is a plain decimal string (`-12.5000000`), character for character. Nothing
 *   is parsed, rounded or reformatted on the way out.
 * - **No formulas.** Memos, labels and home domains are written by whoever
 *   controls the chain record. A spreadsheet runs a cell that begins with `=`,
 *   `+`, `-` or `@` (also behind a tab, carriage return or spaces) as a formula,
 *   so such text gets a leading apostrophe, which spreadsheets read as "this is
 *   text". A genuine number in a `number` column is exempt: `-12.5` stays a
 *   number.
 * - **A byte-order mark.** Excel reads a CSV without one in the machine's
 *   legacy code page and garbles every non-ASCII label or memo. The mark costs
 *   three bytes; tools that read UTF-8 accept or strip it, and the RFC leaves
 *   the encoding open.
 *
 * File-level facts (scope, filters, row count, time, source) travel as leading
 * lines that begin with `# `: they describe the file, not a row, a reader who
 * opens the file sees them first, and `comment="#"` skips them in pandas, R
 * and DuckDB. They are never quoted, because a quoted line no longer starts
 * with `#`; a strict RFC reader sees them as short records.
 */
export type CsvValue = string | number | boolean | null | undefined;

export interface CsvColumn<Row> {
  header: string;
  /** `number`: exact decimal strings pass through as numbers. Default `text`. */
  type?: "text" | "number";
  value: (row: Row) => CsvValue;
}

export const CSV_BOM = "﻿";
const EOL = "\r\n";
const DECIMAL = /^-?\d+(\.\d+)?$/;
// A formula trigger first, or first after whitespace an importer may trim.
const FORMULA = /^[\t\r\n ]*[=+\-@]|^[\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

const quote = (value: string) => (NEEDS_QUOTES.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/** A text cell: formulas neutralised, then quoted when the RFC requires it. */
export function csvText(value: string): string {
  return quote(FORMULA.test(value) ? "'" + value : value);
}

/** One cell. A `number` cell that is not an exact decimal falls back to text rules. */
export function csvCell(value: CsvValue, type: "text" | "number" = "text"): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  // A JavaScript number is a count or a sequence here, never chain text.
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  return type === "number" && DECIMAL.test(value) ? value : csvText(value);
}

/** A file-level note: `# text` on a single line, without a character that would need quoting. */
export const csvComment = (text: string) => "# " + text.replace(/\s+/g, " ").replaceAll('"', "'").trim();

/** The whole file: mark, `# ` notes, header, one record per row. Ends with a line break. */
export function toCsv<Row>({ columns, rows, notes = [] }: { columns: readonly CsvColumn<Row>[]; rows: readonly Row[]; notes?: readonly string[] }): string {
  const lines = [
    ...notes.map(csvComment),
    columns.map((column) => csvText(column.header)).join(","),
    ...rows.map((row) => columns.map((column) => csvCell(column.value(row), column.type)).join(",")),
  ];
  return CSV_BOM + lines.join(EOL) + EOL;
}

/** `2026-11-27T21:30:05Z`: whole seconds, UTC. */
export const csvTimestamp = (at: Date) => at.toISOString().replace(/\.\d{3}Z$/, "Z");

/** A portable file name from scope parts and the export time: `a_b_20261127-213005Z.csv`. */
export function csvFileName(parts: readonly string[], at: Date): string {
  const clean = parts
    .map((part) => part.replace(/[^A-Za-z0-9.-]+/g, "-").replace(/^[-.]+|[-.]+$/g, ""))
    .filter(Boolean)
    .join("_")
    .slice(0, 96);
  const stamp = csvTimestamp(at).replace(/[-:]/g, "").replace("T", "-");
  return `${clean || "export"}_${stamp}.csv`;
}

export interface ExportScope {
  /** What the rows are, e.g. "Transactions of account G…". */
  title: string;
  /** The entity the rows belong to, when there is one. */
  entity?: string;
  /** Active filters as text; omitted or empty reads "none". */
  filters?: readonly string[];
  /** The API path the rows were read from. */
  source: string;
  /** Row order as loaded. */
  order?: string;
  /** Whether more rows exist beyond the exported ones. */
  more: boolean | "unknown";
  /** Why the file stops where it does, when a cap or a failure cut it short. */
  truncated?: string;
  /** Extra file-level notes. */
  notes?: readonly string[];
}

/** The `# ` notes every export opens with: what, of what, how many, when, from where. */
export function exportNotes(scope: ExportScope, rowCount: number, at: Date): string[] {
  const rows = `${rowCount} ${rowCount === 1 ? "row" : "rows"}`;
  return [
    "StellarChain export",
    `Network: Stellar ${EXPLORER_NETWORK.label}`,
    `Content: ${scope.title}`,
    ...(scope.entity ? [`Entity: ${scope.entity}`] : []),
    `Filters: ${scope.filters?.length ? scope.filters.join("; ") : "none"}`,
    ...(scope.order ? [`Order: ${scope.order}`] : []),
    scope.truncated
      ? `Rows: ${rows}. INCOMPLETE: ${scope.truncated}`
      : scope.more === true
        ? `Rows: ${rows}. INCOMPLETE: the list continues beyond these rows; only rows loaded in the page were exported.`
        : scope.more === "unknown"
          ? `Rows: ${rows}. Whether the list continues beyond these rows is not known.`
          : `Rows: ${rows}. The list ends here.`,
    `Generated at: ${csvTimestamp(at)} (UTC)`,
    `Source: Orion, ${ORION_ORIGIN}${scope.source}`,
    "Amounts and identifiers are exact strings; a spreadsheet may round numbers beyond 15 digits when it displays them.",
    "Text that begins with = + - or @ carries a leading apostrophe so a spreadsheet does not run it as a formula.",
    ...(scope.notes ?? []),
  ];
}
