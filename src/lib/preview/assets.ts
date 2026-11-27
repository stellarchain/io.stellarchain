// Sample values for the assets family's preview widgets. Not chain data.
// See docs/ORION-DATA-REQUIREMENTS.md (R-AST-1, R-AST-2) and README.md here.

/** R-AST-1. One asset's transfers per UTC day: how many, and how many distinct senders. */
export interface PreviewTransferDay {
  /** Offset in days before the last complete UTC day; 0 is that day. */
  daysAgo: number;
  transfers: number;
  senders: number;
}
const TRANSFERS = [41200, 39800, 44100, 47300, 45900, 31200, 28700, 43800, 46100, 48900, 52300, 50100, 33400, 30900, 47200, 49800, 55600, 61200, 58400, 36100, 32800, 51700, 54300, 57900, 63800, 60200, 38700, 34100, 56400, 59100];
const SENDERS = [6100, 5900, 6400, 6800, 6600, 4700, 4300, 6300, 6700, 7000, 7400, 7100, 4900, 4600, 6800, 7100, 7800, 8500, 8200, 5300, 4800, 7300, 7600, 8100, 8800, 8400, 5600, 5000, 7900, 8300];
export const PREVIEW_ASSET_TRANSFER_DAYS: readonly PreviewTransferDay[] = TRANSFERS.map((transfers, index) => ({
  daysAgo: TRANSFERS.length - 1 - index,
  transfers,
  senders: SENDERS[index],
}));

/** R-AST-2. One asset's trustline accounts grouped by the size of their balance. */
export interface PreviewHolderBucket {
  /** The balance range, in units of the asset. */
  label: string;
  accounts: number;
  /** Share of the asset's supply held by the accounts in this range, 0 to 100. */
  supplyShare: number;
}
export const PREVIEW_HOLDER_BUCKETS: readonly PreviewHolderBucket[] = [
  { label: "0", accounts: 1412000, supplyShare: 0 },
  { label: "< 10", accounts: 684000, supplyShare: 0.4 },
  { label: "10 – 1K", accounts: 398000, supplyShare: 4.1 },
  { label: "1K – 100K", accounts: 81200, supplyShare: 17.8 },
  { label: "100K – 10M", accounts: 6240, supplyShare: 31.2 },
  { label: "> 10M", accounts: 287, supplyShare: 46.5 },
];
