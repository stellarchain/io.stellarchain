// Sample values for the network and validators pages' preview widgets. Not chain data.
// See docs/ORION-DATA-REQUIREMENTS.md (R-NET-2 to R-NET-5, R-DIR-6) and README.md here.

/** R-NET-2. The stellar-core release each top-tier validator runs. Releases are relative, not real version numbers. */
export const PREVIEW_SOFTWARE: readonly { release: string; validators: number }[] = [
  { release: "Current release", validators: 24 },
  { release: "Previous release", validators: 5 },
  { release: "Two releases back", validators: 1 },
];

/**
 * R-NET-3. The share of each UTC day's ledgers an organisation's validators voted on, thirty days, oldest
 * first. A role, not a real operator: previews never name a chain entity.
 */
export interface PreviewUptime {
  name: string;
  days: readonly number[];
}
const steady = (dips: Record<number, number> = {}) => Array.from({ length: 30 }, (_, day) => dips[day] ?? 1);
export const PREVIEW_UPTIME: readonly PreviewUptime[] = [
  { name: "Organisation A", days: steady() },
  { name: "Organisation B", days: steady({ 11: 0.994 }) },
  { name: "Organisation C", days: steady({ 4: 0.82, 5: 0.97 }) },
  { name: "Organisation D", days: steady() },
  { name: "Organisation E", days: steady({ 19: 0.41, 20: 0, 21: 0.66 }) },
  { name: "Organisation F", days: steady({ 27: 0.991 }) },
  { name: "Organisation G", days: steady() },
  { name: "Organisation H", days: steady({ 8: 0.93 }) },
  { name: "Organisation I", days: steady() },
  { name: "Organisation J", days: steady({ 14: 0.88, 23: 0.996 }) },
];

/** R-DIR-6. Where the top tier's validators run. Places and hosts are roles, not real ones. */
export interface PreviewShare {
  name: string;
  validators: number;
}
export const PREVIEW_HOSTING: { countries: readonly PreviewShare[]; providers: readonly PreviewShare[] } = {
  countries: [
    { name: "Country A", validators: 12 },
    { name: "Country B", validators: 7 },
    { name: "Country C", validators: 5 },
    { name: "Country D", validators: 3 },
    { name: "3 others", validators: 3 },
  ],
  providers: [
    { name: "Host A", validators: 9 },
    { name: "Host B", validators: 8 },
    { name: "Host C", validators: 6 },
    { name: "Host D", validators: 4 },
    { name: "2 others", validators: 3 },
  ],
};

/** R-NET-4. A pending protocol upgrade: who has armed it and when it takes effect. Versions are relative, not real. */
export const PREVIEW_UPGRADE: {
  /** Organisations of the top tier, in order; true once their validators vote for the upgrade. */
  armed: readonly boolean[];
  /** Time until the scheduled upgrade ledger, as the widget words it. */
  scheduledIn: string;
  /** Earlier upgrades, newest first. */
  history: readonly { label: string; ago: string }[];
} = {
  armed: [true, true, true, true, true, false, false],
  scheduledIn: "5 days 18 hours",
  history: [
    { label: "Current version", ago: "96 days ago" },
    { label: "Previous version", ago: "241 days ago" },
  ],
};

/** R-NET-5. Soroban network settings: what one transaction may use against what one ledger may hold. */
export interface PreviewSorobanLimit {
  resource: string;
  perTransaction: number;
  perLedger: number;
}
export const PREVIEW_SOROBAN_SETTINGS: {
  limits: readonly PreviewSorobanLimit[];
  /** Fee rates, as exact stroop strings. */
  rates: readonly { label: string; stroops: string }[];
  /** Lifetime bounds for contract state, in ledgers. */
  ttl: { temporaryMin: number; persistentMin: number; max: number };
} = {
  limits: [
    { resource: "CPU instructions", perTransaction: 100_000_000, perLedger: 500_000_000 },
    { resource: "Entries read", perTransaction: 100, perLedger: 500 },
    { resource: "Entries written", perTransaction: 50, perLedger: 250 },
    { resource: "Bytes read", perTransaction: 200_000, perLedger: 500_000 },
    { resource: "Bytes written", perTransaction: 132_096, perLedger: 286_720 },
    { resource: "Transaction bytes", perTransaction: 132_096, perLedger: 266_240 },
  ],
  rates: [
    { label: "Per 10k instructions", stroops: "25" },
    { label: "Per entry read", stroops: "6250" },
    { label: "Per entry written", stroops: "10000" },
  ],
  ttl: { temporaryMin: 17_280, persistentMin: 2_073_600, max: 3_110_400 },
};
