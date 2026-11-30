import { IS_MAINNET } from "./orion-origin.mjs";

/**
 * The validators of Stellar's top tier and how they are grouped: which
 * organisation runs each signing key. A ledger header names a key, and the
 * StellarChain Directory names the key's validator, but neither says which
 * organisation it belongs to, and consensus counts organisations.
 *
 * This is a reviewed copy of the `[[HOME_DOMAINS]]` and `[[VALIDATORS]]`
 * tables in the configuration Stellar publishes for Pubnet validators. It is
 * configuration, not an observation: it says what operators are asked to run,
 * not what each validator is running now. Re-review it when a ledger is
 * introduced by a key that is not listed here; the validators page says so
 * when that happens. Requirement R-DIR-6 moves this grouping into the
 * Directory.
 */
export interface RegistryValidator {
  /** The validator's signing key (its node id). */
  key: string;
  /** Its name in the published configuration. */
  name: string;
  /** The host its peer address names. */
  host: string;
}
export interface RegistryOrganisation {
  id: string;
  name: string;
  /** The home domain its validators declare. */
  homeDomain: string;
  validators: readonly RegistryValidator[];
}
export interface QuorumRegistry {
  /** The published file this was reviewed from. */
  source: string;
  /** The UTC day of the review. */
  reviewedAt: string;
  organisations: readonly RegistryOrganisation[];
}

export const QUORUM_REGISTRY: QuorumRegistry = {
  source: "https://github.com/stellar/packages/blob/master/docs/examples/pubnet-validator-full/stellar-core.cfg",
  reviewedAt: "2026-11-27",
  organisations: [
    {
      id: "blockdaemon",
      name: "Blockdaemon",
      homeDomain: "stellar.blockdaemon.com",
      validators: [
        { key: "GAAV2GCVFLNN522ORUYFV33E76VPC22E72S75AQ6MBR5V45Z5DWVPWEU", name: "Blockdaemon Validator 1", host: "stellar-full-validator1.bdnodes.net" },
        { key: "GAVXB7SBJRYHSG6KSQHY74N7JAFRL4PFVZCNWW2ARI6ZEKNBJSMSKW7C", name: "Blockdaemon Validator 2", host: "stellar-full-validator2.bdnodes.net" },
        { key: "GAYXZ4PZ7P6QOX7EBHPIZXNWY4KCOBYWJCA4WKWRKC7XIUS3UJPT6EZ4", name: "Blockdaemon Validator 3", host: "stellar-full-validator3.bdnodes.net" },
      ],
    },
    {
      id: "creit",
      name: "Creit",
      homeDomain: "stellar.creit.tech",
      validators: [
        { key: "GBPLJDBFZO2H7QQH7YFCH3HFT6EMC42Z2DNJ2QFROCKETAPY54V4DCZD", name: "Creit Alpha", host: "alpha.validator.stellar.creit.tech" },
        { key: "GDDANSYOYSY5EPSFHBRPCLX6XMHPPLIMHVIDXG6IPQLVVLRI2BN4HMH3", name: "Creit Beta", host: "beta.validator.stellar.creit.tech" },
        { key: "GBF7QOLFPTHUEDUPTT4ZTULDTA3QXDIO75JHKJN2IYD7YGQLYUTR75BT", name: "Creit Gamma", host: "gamma.validator.stellar.creit.tech" },
      ],
    },
    {
      id: "franklin-templeton",
      name: "Franklin Templeton",
      homeDomain: "www.franklintempleton.com",
      validators: [
        { key: "GARYGQ5F2IJEBCZJCBNPWNWVDOFK7IBOHLJKKSG2TMHDQKEEC6P4PE4V", name: "FT SCV 1", host: "stellar1.franklintempleton.com" },
        { key: "GCMSM2VFZGRPTZKPH5OABHGH4F3AVS6XTNJXDGCZ3MKCOSUBH3FL6DOB", name: "FT SCV 2", host: "stellar2.franklintempleton.com" },
        { key: "GA7DV63PBUUWNUFAF4GAZVXU2OZMYRATDLKTC7VTCG7AU4XUPN5VRX4A", name: "FT SCV 3", host: "stellar3.franklintempleton.com" },
      ],
    },
    {
      id: "lobstr",
      name: "LOBSTR",
      homeDomain: "lobstr.co",
      validators: [
        { key: "GCFONE23AB7Y6C5YZOMKUKGETPIAJA4QOYLS5VNS4JHBGKRZCPYHDLW7", name: "LOBSTR 1 (Europe)", host: "v1.stellar.lobstr.co" },
        { key: "GCB2VSADESRV2DDTIVTFLBDI562K6KE3KMKILBHUHUWFXCUBHGQDI7VL", name: "LOBSTR 2 (Europe)", host: "v2.stellar.lobstr.co" },
        { key: "GA5STBMV6QDXFDGD62MEHLLHZTPDI77U3PFOD2SELU5RJDHQWBR5NNK7", name: "LOBSTR 5 (India)", host: "v5.stellar.lobstr.co" },
      ],
    },
    {
      id: "moneygram",
      name: "MoneyGram",
      homeDomain: "moneygram.com",
      validators: [
        { key: "GAVEOQE4O53I7OLY43HIUVKLLMALHSCNPVBKXB46FBDVRTDXRBIPHTFP", name: "MoneyGram Validator 1", host: "v1-stellar.moneygram.com" },
        { key: "GBPBEOYMDXXBP2IG7LDM64YMLVTU3G567HWOKMMDOOCFFDFKAFVRDYM7", name: "MoneyGram Validator 2", host: "v2-stellar.moneygram.com" },
        { key: "GAW3OEQRVXR3XFVLTUPZMLDQHKUSXECDCJYCR3MEAATC2QJ2ELLPXORD", name: "MoneyGram Validator 3", host: "v3-stellar.moneygram.com" },
      ],
    },
    {
      id: "obsrvr",
      name: "Obsrvr",
      homeDomain: "stellar.withobsrvr.com",
      validators: [
        { key: "GDRCZ4IPJR7V3HK4GR45CRTE72SDAOZUF2TDBQ5E5IGWC4KM5TSKU2LS", name: "OBSRVR Validator 1", host: "core-live-1.nodeswithobsrvr.co" },
        { key: "GA2PU4UGMLSFUXGZATHPTDXXX7FOHBAQC57RSJCQUN72WFKTD6CEPQSF", name: "OBSRVR Validator 2", host: "core-live-2.nodeswithobsrvr.co" },
        { key: "GACM6GIRMLXBBZIYJXBDTAEYZ2GJP3JJP5G5K4WDPBS6QFHPJNK6S2FB", name: "OBSRVR Validator 3", host: "core-live-3.nodeswithobsrvr.co" },
      ],
    },
    {
      id: "public-node",
      name: "Public Node",
      homeDomain: "publicnode.org",
      validators: [
        { key: "GCVJ4Z6TI6Z2SOGENSPXDQ2U4RKH3CNQKYUHNSSPYFPNWTLGS6EBH7I2", name: "Boötes", host: "bootes.publicnode.org" },
        { key: "GCIXVKNFPKWVMKJKVK2V4NK7D4TC6W3BUMXSIJ365QUAXWBRPPJXIR2Z", name: "Lyra by BP Ventures", host: "lyra.publicnode.org" },
        { key: "GBLJNN3AVZZPG2FYAYTYQKECNWTQYYUUY2KVFN2OUKZKBULXIXBZ4FCT", name: "Hercules by OG Technologies", host: "hercules.publicnode.org" },
      ],
    },
    {
      id: "range",
      name: "Range",
      homeDomain: "stellar.validator.range.org",
      validators: [
        { key: "GA3NWOLWTIFBYUNDXNE3E7TZSYNQQCKLHZQZFV7KSK7XPDU2ESVGISKT", name: "Range 1", host: "core-1.stellar.range.org" },
        { key: "GA5MQHKWKZF24MWTDXVJE6UYI5QVBYFIVUP24RWYAXQIT5AIMZ6TMUXC", name: "Range 2", host: "core-2.stellar.range.org" },
        { key: "GCSXADVBPPKIDUW6FDJZR25IX4ZA7B7YH63U2AZK7LVHSMLFGCKDBTBI", name: "Range 3", host: "core-3.stellar.range.org" },
      ],
    },
    {
      id: "sdf",
      name: "Stellar Development Foundation",
      homeDomain: "www.stellar.org",
      validators: [
        { key: "GCGB2S2KGYARPVIA37HYZXVRM2YZUEXA6S33ZU5BUDC6THSB62LZSTYH", name: "SDF 1", host: "core-live-a.stellar.org" },
        { key: "GCM6QMP3DLRPTAZW2UZPCPX2LF3SXWXKPMP3GKFZBDSF3QZGV2G5QSTK", name: "SDF 2", host: "core-live-b.stellar.org" },
        { key: "GABMKJM6I25XI4K7U6XWMULOUQIQ27BCTMLS6BYYSOWKTBUXVRJSXHYQ", name: "SDF 3", host: "core-live-c.stellar.org" },
      ],
    },
    {
      id: "ylds",
      name: "YLDS",
      homeDomain: "www.ylds.com",
      validators: [
        { key: "GDSQ7BEI6NCDHDOPABHTFDDOXCUVN4Z5MGYYMBVYW3G5CNHQMQM2RPE5", name: "YLDS Central", host: "stellar-central.ylds.com" },
        { key: "GB3BMQGHJDJ3H2HJATFSXMHMZVXXJT5QCOQDGO3JHH6EISLY3J44CMZK", name: "YLDS East", host: "stellar-east.ylds.com" },
        { key: "GBRMVYACW2T5MVFKZPAJF6PE5KLLRMLYPSPTRJ4SHAIDRSVXYMQNGWB4", name: "YLDS West", host: "stellar-west.ylds.com" },
      ],
    },
  ],
};

export const ACTIVE_QUORUM_REGISTRY = IS_MAINNET ? QUORUM_REGISTRY : null;

/**
 * How many must agree, by the quorum set stellar-core builds from that
 * configuration when every organisation is of high quality: a simple majority
 * of an organisation's validators speaks for it, and of n organisations all
 * but f must agree, where n = 3f + 1 rounded down.
 */
export interface FaultTolerance {
  organisations: number;
  validators: number;
  /** Organisations that must agree for a ledger to close. */
  agree: number;
  /** Organisations that can stop without halting the network. */
  spare: number;
  /** The fewest that, failing together, stop ledgers closing. */
  halt: { organisations: number; validators: number };
  /** The fewest that, misbehaving together, could let two histories close. */
  split: { organisations: number; validators: number };
}

const majority = (size: number) => Math.floor(size / 2) + 1;
const smallest = (values: number[], count: number) => [...values].sort((a, b) => a - b).slice(0, count).reduce((sum, value) => sum + value, 0);

export function faultTolerance(organisations: readonly { validators: readonly unknown[] }[]): FaultTolerance | null {
  const sizes = organisations.map((organisation) => organisation.validators.length);
  const n = sizes.length;
  if (!n || sizes.some((size) => !size)) return null;
  const agree = n - Math.floor((n - 1) / 3);
  // An organisation falls silent once it can no longer reach its own majority.
  const silence = sizes.map((size) => size - majority(size) + 1);
  // Two quorums can share an organisation and still disagree only if the validators they share misbehave.
  const overlap = sizes.map((size) => 2 * majority(size) - size);
  const halting = n - agree + 1;
  const splitting = 2 * agree - n;
  return {
    organisations: n,
    validators: sizes.reduce((sum, size) => sum + size, 0),
    agree,
    spare: n - agree,
    halt: { organisations: halting, validators: smallest(silence, halting) },
    split: { organisations: splitting, validators: smallest(overlap, splitting) },
  };
}
