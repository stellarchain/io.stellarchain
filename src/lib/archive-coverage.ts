export type LedgerRange = { from: number; through: number };

export interface ArchiveCoverage {
  status: "complete" | "partial" | "unconfirmed";
  summary: string;
  notes: string[];
}

export type ArchiveCoverageFlags = {
  complete?: boolean;
  truncated?: boolean;
  missing_ranges?: readonly unknown[];
};

const SOURCE = "hash_verified_archive_and_horizon";
const SCOPE = "global_and_account_transactions_operations_payments_effects_and_ledger_pages";
const MAX_DISPLAYED_GAPS = 20;

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function range(from: unknown, through: unknown): LedgerRange | undefined {
  if (typeof from === "number" && typeof through === "number" && Number.isSafeInteger(from) &&
      Number.isSafeInteger(through) && from > 0 && through >= from && through <= 0xffffffff) {
    return { from, through };
  }
}

function utc(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T.*Z$/.test(value)) return;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}

/** Explicit provider gaps override a claim of complete coverage. */
export function reportsPartialArchiveCoverage(coverage: Readonly<Record<string, unknown>> | null | undefined): boolean {
  return coverage?.complete === false || coverage?.truncated === true ||
    (Array.isArray(coverage?.missing_ranges) && coverage.missing_ranges.length > 0);
}

export function reportsCompleteArchiveCoverage(coverage: Readonly<Record<string, unknown>> | null | undefined): boolean {
  return coverage?.complete === true && !reportsPartialArchiveCoverage(coverage);
}

export function completeArchiveLedgerRange(value: unknown): LedgerRange | undefined {
  const coverage = object(value);
  if (coverage && reportsCompleteArchiveCoverage(coverage) &&
      (coverage.truncated == null || coverage.truncated === false) &&
      (coverage.missing_ranges == null || Array.isArray(coverage.missing_ranges))) {
    return range(coverage.minimum_ledger, coverage.valid_through);
  }
}

/** Report only the common, validated provider bounds for the pages in the loaded window. */
export function describeArchiveCoverage(pages: readonly unknown[]): ArchiveCoverage {
  const parsed = pages.map(page => {
    const response = object(page);
    const declared = object(response?.coverage);
    const missing = Array.isArray(declared?.missing_ranges) ? declared.missing_ranges : [];
    return {
      declared,
      bounds: range(declared?.minimum_ledger, declared?.valid_through),
      observation: utc(response?.as_of ?? declared?.as_of),
      missing,
      partial: reportsPartialArchiveCoverage(declared),
    };
  });
  const bounds = parsed.flatMap(page => page.bounds ? [page.bounds] : []);
  const common = bounds.length > 0 && bounds.length === pages.length
    ? range(Math.max(...bounds.map(page => page.from)), Math.min(...bounds.map(page => page.through)))
    : undefined;
  const status = parsed.some(page => page.partial) ? "partial"
    : common && parsed.every(page => page.declared?.complete === true) ? "complete" : "unconfirmed";
  const summary = status === "partial" ? "Orion reports partial archive coverage"
    : status === "complete" ? "Orion reports complete archive coverage" : "Archive coverage unconfirmed";
  const notes = [summary];
  if (common) notes.push(`Reported ledger bounds ${common.from}–${common.through}`);
  if (parsed.length && parsed.every(page => page.declared?.source === SOURCE))
    notes.push("Provider source Orion's hash-verified archive and Horizon");
  if (parsed.length && parsed.every(page => page.declared?.scope === SCOPE))
    notes.push("Provider scope ledgers and global or account transactions, operations, payments and effects");
  const gaps = new Set<string>();
  for (const { missing } of parsed) {
    for (const entry of missing.slice(0, MAX_DISPLAYED_GAPS)) {
      const gap = object(entry);
      const ledger = range(gap?.from_ledger, gap?.to_ledger);
      if (ledger) gaps.add(`${ledger.from}–${ledger.through}`);
    }
  }
  notes.push(...[...gaps].slice(0, MAX_DISPLAYED_GAPS).map(gap => `Reported missing ledgers ${gap}`));
  if (gaps.size > MAX_DISPLAYED_GAPS || parsed.some(page => page.missing.length > MAX_DISPLAYED_GAPS))
    notes.push("Additional missing intervals were reported");
  const times = parsed.flatMap(page => page.observation ? [page.observation] : []).sort();
  if (times.length && times.length === pages.length) notes.push(`Provider observation ${times[0]}`);
  if (!common) notes.push("The loaded pages do not establish a common covered ledger range");
  return { status, summary, notes };
}
