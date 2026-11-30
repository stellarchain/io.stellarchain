import {
  TransactionBuilder,
  FeeBumpTransaction,
} from "@stellar/stellar-sdk/base";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";
export function decodeEnvelopeDetails(value?: string) {
  if (!value) return null;
  try {
    const envelope = TransactionBuilder.fromXDR(value, EXPLORER_NETWORK.networkPassphrase),
      feeBump = envelope instanceof FeeBumpTransaction,
      inner = feeBump ? envelope.innerTransaction : envelope;
    const ext = inner.tx.ext.toXdrObject(),
      data = ext.v === 1 ? ext.sorobanData : null;
    const signatures = [
      ...envelope.signatures.map((s) => ({
        scope: feeBump ? "Fee payer" : "Transaction",
        value: s,
      })),
      ...(feeBump
        ? inner.signatures.map((s) => ({
            scope: "Inner transaction",
            value: s,
          }))
        : []),
    ].map(({ scope, value }) => {
      const wire = value.toXdrObject();
      return {
        scope,
        hint: Array.from(wire.hint)
          .map((b) => b.toString(16).padStart(2, "0"))
          .join(""),
        signature: btoa(String.fromCharCode(...wire.signature)),
      };
    });
    return {
      feeBump,
      source: inner.source,
      sequence: inner.sequence,
      maxFee: envelope.fee,
      feeSource: feeBump ? envelope.feeSource : inner.source,
      innerHash: feeBump
        ? Array.from(inner.hash())
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("")
        : null,
      innerMaxFee: feeBump ? inner.fee : null,
      timeBounds: inner.timeBounds,
      signatures,
      resources: data
        ? {
            instructions: data.resources.instructions,
            readBytes: data.resources.diskReadBytes,
            writeBytes: data.resources.writeBytes,
            readOnlyEntries: data.resources.footprint.readOnly.length,
            readWriteEntries: data.resources.footprint.readWrite.length,
            resourceFee: data.resourceFee.toString(),
          }
        : null,
    };
  } catch {
    return null;
  }
}
