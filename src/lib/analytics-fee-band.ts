type FeeBand = {
  min_stroops: string;
  min_inclusive: boolean;
  max_stroops: string | null;
};

/** Reconcile the exact paid stroops against a validated band and transaction count. */
export function feeBandPaidReconciles(band: FeeBand, count: string, paid: string): boolean {
  if (count === "0") return paid === "0";

  const transactions = BigInt(count);
  const stroops = BigInt(paid);
  const minimum = BigInt(band.min_stroops) + (band.min_inclusive ? BigInt(0) : BigInt(1));
  return stroops >= transactions * minimum &&
    (band.max_stroops === null || stroops <= transactions * BigInt(band.max_stroops));
}
