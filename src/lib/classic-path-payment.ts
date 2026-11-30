import { readOperationAsset } from "./operation-asset";
import { parseUnsignedStellarAmount } from "./stellar-amount";

const ZERO = BigInt(0);
const MAX_CLASSIC_AMOUNT = BigInt("9223372036854775807");

function exactAmount(value: unknown, positive = false) {
  if (typeof value !== "string") return null;
  const units = parseUnsignedStellarAmount(value);
  return units !== null && units <= MAX_CLASSIC_AMOUNT && (!positive || units > ZERO) ? { value, units } : null;
}

/** Resolve each path leg independently. Limits express constraints, never moved amounts. */
export function readClassicPathPayment(operation: object, successful?: boolean) {
  const row = operation as Record<string, unknown>;
  const strictReceive = row.type === "path_payment_strict_receive";
  if (!strictReceive && row.type !== "path_payment_strict_send") return null;

  const outcome = successful ?? row.transaction_successful;
  const executed = outcome === true;
  let source = exactAmount(row.source_amount ?? row.send_amount, executed);
  let destination = exactAmount(row.amount, executed);
  if (source && row.source_amount != null && row.send_amount != null && source.units !== exactAmount(row.send_amount)?.units)
    source = null;

  if (executed) {
    if (strictReceive && source && row.source_max != null) {
      const maximum = exactAmount(row.source_max, true);
      if (!maximum || source.units > maximum.units) source = null;
    }
    if (!strictReceive && destination && row.destination_min != null) {
      const minimum = exactAmount(row.destination_min, true);
      if (!minimum || destination.units < minimum.units) destination = null;
    }
  } else if (outcome === false) {
    // Orion uses zero for the unknown result leg of a failed path payment.
    if (strictReceive && source?.units === ZERO) source = null;
    if (!strictReceive && destination?.units === ZERO) destination = null;
  }

  return {
    source: { amount: source?.value, asset: readOperationAsset(operation, "source_") },
    destination: { amount: destination?.value, asset: readOperationAsset(operation) },
  };
}
