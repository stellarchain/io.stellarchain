import { hasAccountIdentity } from "./account-detail-read";
import { isLedgerSequence } from "./ledger-sequence";
import { recordedChainTime, recordedChainTimeAfter } from "./recorded-chain-time";
import { parseIssuedAssetId } from "./stellar-model";

export const ISSUER_CONTROLS = [
  { key: "auth_required", label: "Approval required", short: "Approval", help: "The issuer must approve trustlines before they can receive this asset." },
  { key: "auth_revocable", label: "Revocable", short: "Revocable", help: "The issuer can revoke authorization on an existing trustline." },
  { key: "auth_immutable", label: "Immutable", short: "Immutable", help: "This flag prevents changing the authorization policy and merging the issuer account." },
  { key: "auth_clawback_enabled", label: "Clawback", short: "Clawback", help: "When set, new trustlines default to clawback enabled. Individual trustlines have their own state." },
] as const;

const fields = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const flag = (value: unknown) => typeof value === "boolean" ? value : null;
const weight = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 255 ? value : null;

/** Missing and malformed account controls never imply a disabled setting. */
export function issuerFlags(value: unknown) {
  const source = fields(value);
  return {
    auth_required: flag(source.auth_required),
    auth_revocable: flag(source.auth_revocable),
    auth_immutable: flag(source.auth_immutable),
    auth_clawback_enabled: flag(source.auth_clawback_enabled),
  };
}

/** The issuer account is a separate observation from the asset and trustline snapshots. */
export function parseIssuerAccountObservation(value: unknown, id: string, startedAt: number) {
  const asset = parseIssuedAssetId(id);
  const readTime = new Date(startedAt);
  if (!asset || !hasAccountIdentity(value, asset.issuer) || !Number.isFinite(readTime.valueOf())) {
    throw Error("The source did not return a valid observation for the exact issuer.");
  }
  const observedAt = readTime.toISOString(), modified = recordedChainTime.safeParse(value.last_modified_time);
  const lastModifiedAt = modified.success && !recordedChainTimeAfter(modified.data, observedAt) ? modified.data : null;
  const thresholds = fields(value.thresholds);
  const signers = Array.isArray(value.signers) ? value.signers.map(fields).filter(signer => signer.key === asset.issuer) : [];
  return {
    issuer: asset.issuer,
    lastModifiedLedger: isLedgerSequence(value.last_modified_ledger) ? value.last_modified_ledger : null,
    lastModifiedAt,
    observedAt,
    flags: issuerFlags(value.flags),
    thresholds: {
      low_threshold: weight(thresholds.low_threshold),
      med_threshold: weight(thresholds.med_threshold),
      high_threshold: weight(thresholds.high_threshold),
    },
    masterWeight: signers.length === 1 && signers[0].type === "ed25519_public_key" ? weight(signers[0].weight) : null,
  };
}
