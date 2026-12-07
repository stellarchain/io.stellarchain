// Warnings a reader can check. Each signal names the rule it meets and what it
// rests on: a StellarChain Directory warning label (its description of an
// address or asset, not a finding by this explorer), a comparison with the
// Directory's verified assets, or one of the likely-spam rules the histories
// already use. Nothing here infers intent.
import { directoryAssetId, directoryRisk, directoryRiskLabel, directoryRiskText, directoryVerifiedEntry, type DirectoryEntry, type DirectoryIndex, type DirectoryRiskFlag } from "./directory";
import { assetWithIssuer } from "./explorer-discovery";
import { readOperationAsset } from "./operation-asset";
import { spamReason } from "./spam";
import { decodeInvocation, type EvidenceOperation } from "./transaction-evidence";

export type RiskLevel = "danger" | "caution";
/** The kind of record a page shows, which the warning's words name. */
export type RiskScope = "transaction" | "operation" | "account" | "contract" | "asset";
export type RiskRule = "label" | "look-alike" | "dust" | "airdrop" | "memo-link";

export interface RiskSignal {
  /** `danger`: a published warning label. `caution`: a likely-spam or look-alike rule. */
  level: RiskLevel;
  rule: RiskRule;
  kind: "address" | "asset" | "memo";
  /** The address, the asset (`CODE:ISSUER`), or the web address found in the memo. */
  subject: string;
  /** What the subject is here, such as "Recipient", "Asset issuer" or "This account". */
  roles: string[];
  /** The Directory record a label rests on. */
  entry?: DirectoryEntry;
  /** Look-alikes: issuers the Directory verifies for the same code; `native` for XLM. */
  verified?: string[];
}

/** The Directory facts the rules read. */
export interface RiskDirectory {
  address: (id: string) => DirectoryEntry | undefined;
  asset: (asset: string) => DirectoryEntry | undefined;
  /** Issuers of verified assets with this code, compared without case; `native` for XLM. */
  verifiedIssuers: (code: string) => readonly string[];
  /** The same test the histories' airdrop rule applies. */
  verifiedAsset: (asset: string) => boolean;
}

export function riskDirectory(index: DirectoryIndex): RiskDirectory {
  const byCode = new Map<string, string[]>();
  for (const record of index.records) {
    if (record.kind !== "asset" || !record.code || !directoryVerifiedEntry(index.assets.get(record.id))) continue;
    const code = record.code.toUpperCase();
    byCode.set(code, [...(byCode.get(code) ?? []), record.issuer ?? "native"]);
  }
  return {
    address: id => index.addresses.get(id),
    asset: asset => index.assets.get(directoryAssetId(asset)),
    verifiedIssuers: code => byCode.get(code.toUpperCase()) ?? [],
    verifiedAsset: asset => directoryVerifiedEntry(index.assets.get(directoryAssetId(asset))),
  };
}

const ADDRESS = /^[GC][A-Z2-7]{55}$/;
const ISSUED = /^[A-Za-z0-9]{1,12}:G[A-Z2-7]{55}$/;
// Operation fields that name a participant, and the part it plays.
const FIELD_ROLES: Readonly<Record<string, string>> = {
  from: "Sender", to: "Recipient", funder: "Funder", into: "Merge destination",
  trustor: "Trustor", trustee: "Asset issuer", claimant: "Claimant", sponsor: "Sponsor", sponsored_id: "Sponsored account",
  begin_sponsor: "Sponsor", inflation_dest: "Inflation destination", signer_key: "Signer", account_id: "Account",
  trustline_account_id: "Account", data_account_id: "Account", signer_account_id: "Account",
  asset_issuer: "Asset issuer", source_asset_issuer: "Asset issuer", selling_asset_issuer: "Asset issuer", buying_asset_issuer: "Asset issuer",
};
const ACCOUNT_ROLES: Readonly<Record<string, string>> = { create_account: "New account", account_merge: "Merged account" };
const ASSET_PREFIXES = ["", "source_", "selling_", "buying_"];

export interface Participants {
  /** Each address and its parts, in first-seen order. */
  addresses: Map<string, string[]>;
  /** Each issued asset (`CODE:ISSUER`) and its parts. */
  assets: Map<string, string[]>;
}

const records = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === "object") : []);

/** Every address and issued asset a transaction's envelope and operation records name. */
export function transactionParticipants(tx: { source_account: string; fee_account?: string }, ops: readonly EvidenceOperation[]): Participants {
  const addresses = new Map<string, string[]>(), assets = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, role: string) => {
    const roles = map.get(key) ?? [];
    if (!roles.includes(role)) roles.push(role);
    map.set(key, roles);
  };
  const address = (value: unknown, role: string) => { if (typeof value === "string" && ADDRESS.test(value)) add(addresses, value, role); };
  const asset = (value: unknown, role = "Asset") => { if (typeof value === "string" && ISSUED.test(value)) add(assets, value, role); };
  address(tx.source_account, "Source account");
  if (tx.fee_account !== tx.source_account) address(tx.fee_account, "Fee payer");
  for (const op of ops) {
    if (op.source_account !== tx.source_account) address(op.source_account, "Operation source");
    for (const [field, role] of Object.entries(FIELD_ROLES)) address(op[field], role);
    address(op.account, ACCOUNT_ROLES[op.type] ?? "Account");
    for (const claimant of records(op.claimants)) address(claimant.destination, "Claimant");
    for (const change of records(op.asset_balance_changes)) {
      address(change.from, "Sender");
      address(change.to, "Recipient");
      asset(readOperationAsset(change));
    }
    address(decodeInvocation(op)?.contract, "Contract");
    for (const prefix of ASSET_PREFIXES) asset(readOperationAsset(op, prefix));
    asset(op.asset);
    for (const hop of records(op.path)) asset(readOperationAsset(hop), "Path asset");
  }
  return { addresses, assets };
}

// A web address in a memo: a scheme, `www.`, or a host on a common top-level domain.
const MEMO_LINK = /(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|app|xyz|top|site|online|finance|info|biz|me|cc|vip|pro|live|link|club|fun|shop|store|cash|money|gift|digital|network|exchange|claim|claims|reward|bonus|lol|cfd|sbs|icu|cyou|buzz|tk|ml|ga|cf|gq|ru)\b(?:\/[^\s]*)?/i;

/** The first web address in a memo, or null. */
export function memoLink(memo: unknown): string | null {
  return typeof memo === "string" ? MEMO_LINK.exec(memo)?.[0] ?? null : null;
}

/** Who an operation delivers to, other than its own source: the side the spam rules judge it from. */
function recipient(op: EvidenceOperation): string | undefined {
  if (op.type === "create_claimable_balance") return op.claimants?.find(claimant => claimant?.destination !== op.source_account)?.destination;
  return typeof op.to === "string" && op.to !== op.source_account ? op.to : undefined;
}

const RULES: readonly RiskRule[] = ["label", "look-alike", "dust", "airdrop", "memo-link"];
const ordered = (signals: RiskSignal[]) =>
  signals.sort((a, b) => Number(a.level === "caution") - Number(b.level === "caution") || RULES.indexOf(a.rule) - RULES.indexOf(b.rule));

/** A record the Directory warns about: by a structured risk flag, or by a risk word as its label. */
function labelled(entry: DirectoryEntry | undefined) {
  return entry && directoryRisk(entry) ? entry : undefined;
}
/** How a headline says the warning: the label when it is the risk word, the flag when the label is a name. */
const warned = (entry: DirectoryEntry) =>
  directoryRiskLabel(entry.label) ? `labelled “${entry.label}”` : `flagged as “${directoryRiskText(entry)}”`;

function lookAlike(asset: string, roles: string[], directory: RiskDirectory): RiskSignal | null {
  const verified = directory.verifiedIssuers(asset.split(":")[0]);
  return verified.length && !directory.verifiedAsset(asset)
    ? { level: "caution", rule: "look-alike", kind: "asset", subject: asset, roles, verified: [...verified] }
    : null;
}

/**
 * Warnings for a transaction: Directory warning labels on any participant or
 * asset, issued assets that share a code with a verified one, dust payments
 * and unverified claimable balances sent to another account, and a web
 * address in a text memo. Rules that need the Directory wait for it.
 */
export function transactionRiskSignals(
  tx: { source_account: string; fee_account?: string; memo_type?: string; memo?: string },
  ops: readonly EvidenceOperation[],
  directory: RiskDirectory | null,
): RiskSignal[] {
  const signals: RiskSignal[] = [];
  const { addresses, assets } = transactionParticipants(tx, ops);
  if (directory) {
    for (const [id, roles] of addresses) {
      const entry = labelled(directory.address(id));
      if (entry) signals.push({ level: "danger", rule: "label", kind: "address", subject: id, roles, entry });
    }
    for (const [asset, roles] of assets) {
      const entry = labelled(directory.asset(asset));
      if (entry) signals.push({ level: "danger", rule: "label", kind: "asset", subject: asset, roles, entry });
      const similar = lookAlike(asset, roles, directory);
      if (similar) signals.push(similar);
    }
  }
  const spam = new Set<RiskRule>();
  for (const op of ops) {
    const account = recipient(op);
    if (!account) continue;
    // Labels are the danger rule's; here only the dust and airdrop rules count.
    const reason = spamReason(op, { account, flagged: () => false, verifiedAsset: directory?.verifiedAsset });
    if ((reason === "dust" || reason === "airdrop") && !spam.has(reason)) {
      spam.add(reason);
      signals.push({ level: "caution", rule: reason, kind: "address", subject: op.from ?? op.source_account, roles: ["Sender"] });
    }
  }
  const link = tx.memo_type === "text" ? memoLink(tx.memo) : null;
  if (link) signals.push({ level: "caution", rule: "memo-link", kind: "memo", subject: link, roles: ["Memo"] });
  return ordered(signals);
}

/** Warnings about the record a page shows: its own label, its issuer's, or a look-alike code. */
export function subjectRiskSignals(kind: "account" | "contract" | "asset", id: string, directory: RiskDirectory | null): RiskSignal[] {
  if (!directory) return [];
  const signals: RiskSignal[] = [];
  if (kind !== "asset") {
    const entry = labelled(directory.address(id));
    if (entry) signals.push({ level: "danger", rule: "label", kind: "address", subject: id, roles: [`This ${kind}`], entry });
    return signals;
  }
  if (!ISSUED.test(id)) return signals;
  const own = labelled(directory.asset(id));
  if (own) signals.push({ level: "danger", rule: "label", kind: "asset", subject: id, roles: ["This asset"], entry: own });
  const issuer = id.split(":")[1], issuerEntry = labelled(directory.address(issuer));
  if (issuerEntry) signals.push({ level: "danger", rule: "label", kind: "address", subject: issuer, roles: ["Issuer"], entry: issuerEntry });
  const similar = lookAlike(id, ["This asset"], directory);
  if (similar) signals.push(similar);
  return ordered(signals);
}

/** The warning's headline: the record's own label first, then what it involves, then the strongest rule. */
export function riskHeadline(signals: readonly RiskSignal[], scope: RiskScope) {
  const danger = signals.filter(signal => signal.level === "danger");
  const own = danger.find(signal => signal.roles.includes(`This ${scope}`));
  if (own?.entry) return directoryRiskLabel(own.entry.label)
    ? `The StellarChain Directory labels this ${scope} “${own.entry.label}”`
    : `The StellarChain Directory flags this ${scope} as “${directoryRiskText(own.entry)}”`;
  const issuer = scope === "asset" ? danger.find(signal => signal.roles.includes("Issuer")) : undefined;
  if (issuer?.entry) return `This asset’s issuer is ${warned(issuer.entry)}`;
  if (danger.length) {
    const kinds = new Set(danger.map(signal => signal.kind)), said = new Set(danger.map(signal => signal.entry && warned(signal.entry)));
    const what = danger.length === 1 ? `an ${danger[0].kind}` : `${danger.length} ${kinds.size > 1 ? "addresses and assets" : kinds.has("asset") ? "assets" : "addresses"}`;
    return `This ${scope} involves ${what} ${said.size === 1 && danger[0].entry ? warned(danger[0].entry) : "with warning labels"}`;
  }
  const [first] = signals;
  if (first.rule === "look-alike") {
    const code = first.subject.split(":")[0];
    return scope === "asset" ? `This is not the ${code} the StellarChain Directory verifies` : `This ${scope} uses ${code} from an issuer the StellarChain Directory does not verify`;
  }
  return first.rule === "memo-link" ? `This ${scope}’s memo contains a web address` : `This ${scope} looks like spam`;
}

const OWN_GUIDANCE: Partial<Record<RiskScope, string>> = {
  account: "Do not send this account funds, sign anything it asks for, or share a secret key.",
  contract: "Do not send this contract funds or authorize calls to it, and never share a secret key.",
  asset: "Do not accept, buy or add a trustline for this asset, and never share a secret key.",
};

/** What a reader should not do, for what is labelled or the rules met. */
export function riskGuidance(signals: readonly RiskSignal[], scope: RiskScope) {
  const danger = signals.filter(signal => signal.level === "danger");
  if (danger.length) {
    const own = OWN_GUIDANCE[scope];
    if (own) return own;
    // A transaction or operation: guidance for what is labelled, addresses before assets.
    const addresses = danger.filter(signal => signal.kind === "address").length;
    if (addresses) return addresses === 1
      ? "Do not send funds to this address, sign anything it asks for, or share a secret key."
      : "Do not send funds to these addresses, sign anything they ask for, or share a secret key.";
    return danger.length === 1 ? OWN_GUIDANCE.asset! : "Do not accept, buy or add a trustline for these assets, and never share a secret key.";
  }
  const lines: string[] = [];
  if (signals.some(signal => signal.rule === "look-alike"))
    lines.push(scope === "asset" ? "Check the issuer before you accept, buy or add a trustline for this asset." : "Check an asset’s issuer, not only its code, before you accept or buy it.");
  if (signals.some(signal => signal.rule !== "look-alike")) lines.push("Do not open links from memos, claim assets you do not recognise, or share a secret key.");
  return lines.join(" ");
}

/** One flagged record as the risk list shows it. */
export interface DirectoryRiskRow {
  id: string;
  kind: "account" | "contract" | "asset";
  /** An address's published label, if any. An asset is always named by code and shortened issuer, then by its label when that is a name. */
  name: string | null;
  /** Assets only: the whole identity, `CODE:ISSUER` or `XLM`. */
  asset?: string;
  /** The record's first flag, which the row prints. */
  flag: DirectoryRiskFlag;
}
/** Every record that carries a structured risk flag, addresses first, with the flags counted by type (most first). */
export function directoryRiskRows(index: Pick<DirectoryIndex, "addressesById" | "assetsById">): { rows: DirectoryRiskRow[]; types: [DirectoryRiskFlag["type"], number][] } {
  const rows: DirectoryRiskRow[] = [];
  const counts = new Map<DirectoryRiskFlag["type"], number>();
  const count = (flags: readonly DirectoryRiskFlag[]) => { for (const flag of flags) counts.set(flag.type, (counts.get(flag.type) ?? 0) + 1); };
  for (const row of index.addressesById.values()) {
    const flag = row.risk_flags?.[0];
    if (!flag) continue;
    rows.push({ id: row.address, kind: row.type.endsWith("contract") ? "contract" : "account", name: row.label ?? null, flag });
    count(row.risk_flags!);
  }
  for (const row of index.assetsById.values()) {
    const flag = row.risk_flags?.[0];
    if (!flag) continue;
    const asset = row.issuer ? `${row.asset_code}:${row.issuer}` : "XLM";
    // The identity leads. A label that is only the risk word names nothing, and the row prints the flag beside it.
    const identity = assetWithIssuer(asset);
    rows.push({ id: row.id, kind: "asset", name: row.label && !directoryRiskLabel(row.label) ? `${identity} · ${row.label}` : identity, asset, flag });
    count(row.risk_flags!);
  }
  return { rows, types: [...counts].sort((a, b) => b[1] - a[1]) };
}
