export interface IssuerEvidence {
  kind: "official_issuer_listing";
  url: string;
  title: string;
  documentHash?: string;
}
export interface ReviewedAsset {
  id: string;
  code: string;
  name: string;
  organization: string;
  checkedAt: string;
  expiresAt: string;
  evidence: IssuerEvidence[];
}
export interface AssetIdentity {
  status: "confirmed" | "different_issuer" | "unreviewed" | "native";
  reference?: ReviewedAsset;
}
export const ISSUER_REGISTRY_VERSION = "2026-11-07.1";
// Independent official pages were retrieved and their exact issuer addresses
// checked on this date. Neither a matching symbol nor SEP-1 alone earns this label.
const checkedAt = "2026-11-07T10:20:00Z";
const expiresAt = "2026-12-07T10:20:00Z";
export const REVIEWED_ASSETS: readonly ReviewedAsset[] = [
  {
    id: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    code: "USDC",
    name: "USD Coin",
    organization: "Circle",
    checkedAt,
    expiresAt,
    evidence: [
      {
        kind: "official_issuer_listing",
        title: "Circle · official USDC addresses",
        url: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
        documentHash:
          "3eb51d6533e3d07e287d25c15a7abfafd04b5fb20ad2251bb486627b7731f911",
      },
    ],
  },
  {
    id: "EURC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2",
    code: "EURC",
    name: "EURC",
    organization: "Circle",
    checkedAt,
    expiresAt,
    evidence: [
      {
        kind: "official_issuer_listing",
        title: "Circle · official EURC addresses",
        url: "https://developers.circle.com/stablecoins/eurc-contract-addresses",
        documentHash:
          "4586a8b58d0770ac4f646437d9111b104d49ab411a8c610a39256b75c84fcee0",
      },
    ],
  },
  {
    id: "AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA",
    code: "AQUA",
    name: "Aquarius",
    organization: "Aquarius",
    checkedAt,
    expiresAt,
    evidence: [
      {
        kind: "official_issuer_listing",
        title: "Aquarius · official integration example",
        url: "https://docs.aqua.network/developers/code-examples/get-pools-info",
        documentHash:
          "aedaed5b09662fc5f53a8556a0831464191fe195f11e3ddec057ddf042ab7421",
      },
    ],
  },
  {
    id: "SHX:GDSTRSHXHGJ7ZIVRBXEYE5Q74XUVCUSEKEBR7UCHEUUEK72N7I7KJ6JH",
    code: "SHX",
    name: "Stronghold SHx",
    organization: "Stronghold",
    checkedAt,
    expiresAt,
    evidence: [
      {
        kind: "official_issuer_listing",
        title: "Stronghold · SHx ledger addresses",
        url: "https://stronghold.co/shx",
        documentHash:
          "4cf22d78f92c6222b9a4baa4ef859cd69d70c2561cec3a8ee8b70d87052efbf4",
      },
    ],
  },
  {
    id: "PYUSD:GDQE7IXJ4HUHV6RQHIUPRJSEZE4DRS5WY577O2FY6YQ5LVWZ7JZTU2V5",
    code: "PYUSD",
    name: "PayPal USD",
    organization: "Paxos",
    checkedAt,
    expiresAt,
    evidence: [
      {
        kind: "official_issuer_listing",
        title: "Paxos · Stellar PYUSD issuer",
        url: "https://docs.paxos.com/api-reference/endpoints/deposit-addresses/create-deposit-address",
        documentHash:
          "29fcb7e9610a7955faff583eed39a2b2259285123d154bbfa6ec5aa7a897def8",
      },
    ],
  },
  {
    id: "USDT0:GATISXX6BZ6NC7IKQBY37CJD4SOZL3CYZJWXEDG6JVIY4WBS6KXJHN6Q",
    code: "USDT0",
    name: "USDT0",
    organization: "Everdawn Labs",
    checkedAt,
    expiresAt,
    evidence: [
      {
        kind: "official_issuer_listing",
        title: "Stellar Developer Docs · USDT0 Mainnet addresses",
        url: "https://developers.stellar.org/docs/tokens/usdt0-layerzero",
        documentHash:
          "b14e67db6872e8407840a7ef682a07416932ce74829fd2b5045a4b9824b49ebb",
      },
      {
        kind: "official_issuer_listing",
        title: "Stellar Developer Docs · USDT0 launch",
        url: "https://developers.stellar.org/launch/usdt0",
        documentHash:
          "610e72c7f7635f54ddde19e7b8cd61acff4ba933423fc72c9eb70dc34fa6c06c",
      },
    ],
  },
];
export function currentIssuerReviews(now = Date.now()) {
  return REVIEWED_ASSETS.filter(
    (entry) =>
      Date.parse(entry.checkedAt) <= now && Date.parse(entry.expiresAt) > now,
  );
}
export function assetIdentity(id: string, now = Date.now()): AssetIdentity {
  if (id === "native" || id === "XLM") return { status: "native" };
  const current = currentIssuerReviews(now);
  const exact = current.find((entry) => entry.id === id);
  if (exact) return { status: "confirmed", reference: exact };
  const sameCode = current.find((entry) => entry.code === id.split(":")[0]);
  return sameCode
    ? { status: "different_issuer", reference: sameCode }
    : { status: "unreviewed" };
}
