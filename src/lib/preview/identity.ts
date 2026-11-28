// Sample values for identity preview widgets. Nothing here is chain data or
// directory data: the names are generic and the identifiers are not addresses.
// See docs/ORION-DATA-REQUIREMENTS.md and docs/DIRECTORY-SOTA-PROPOSAL.md.

/**
 * R-DIR-1 · the profile the Directory would publish for one identity: a
 * category, tags, the domain that vouches for it and a logo.
 */
export const PREVIEW_IDENTITY_PROFILE = {
  name: "Sample Exchange",
  monogram: "SE",
  category: "Exchange",
  tags: ["Custodial", "Hot wallet", "Deposits"],
  domain: "exchange.example",
  domainProof: "lists this address",
  members: "14 addresses in this project",
} as const;

/**
 * R-DIR-2 · one project and the identities that belong to it, by role. A
 * member is one identifier or a counted group of them.
 */
export const PREVIEW_IDENTITY_PROJECT = {
  name: "Sample DEX",
  monogram: "SD",
  category: "DEX",
  domain: "dex.example",
  members: [
    { role: "Router", kind: "contract", count: 1, shown: "CSMP…RTR1" },
    { role: "Pool factory", kind: "contract", count: 1, shown: "CSMP…FCT1" },
    { role: "Pools", kind: "contract", count: 203, shown: "203 contracts" },
    { role: "Token", kind: "asset", count: 1, shown: "SMPL" },
    { role: "Treasury", kind: "account", count: 2, shown: "2 accounts" },
    { role: "Fee collector", kind: "account", count: 1, shown: "GSMP…FEE1" },
  ],
} as const;

/**
 * R-DIR-3 · risk flags with their evidence, and where each one shows: beside
 * an address in a list, in a search result, and at the top of a page.
 */
export const PREVIEW_IDENTITY_RISK = {
  genuine: { label: "Sample Exchange", shown: "GSMP…EX01", note: "Exchange · exchange.example" },
  row: { label: "Sample Airdrop", shown: "GSMP…AIR1", flag: "Phishing", severity: "unsafe" },
  search: { label: "Sarnple Exchange", shown: "GSMP…FAK1", flag: "Impersonation", severity: "unsafe", impersonates: "Sample Exchange" },
  header: { label: "Sample Token", flag: "Spam", severity: "caution", evidence: "3 public reports", reviewed: "Reviewed 14 Jan 2026", basis: "Unsolicited payments to 1,200 accounts" },
} as const;

/** R-IDN-1 · a federation name resolved for an account, checked in both directions. */
export const PREVIEW_IDENTITY_FEDERATION = {
  name: "alice",
  domain: "wallet.example",
  account: "GSMP…ALC1",
  check: "Forward and reverse lookups agree",
} as const;
