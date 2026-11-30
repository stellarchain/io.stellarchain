// Each Explorer deployment has one immutable network and one approved Orion origin.
export const EXPLORER_NETWORKS = Object.freeze({
  mainnet: Object.freeze({
    id: "mainnet", label: "Mainnet", localPort: 3000,
    origin: "https://pubnet.stellarchain.io",
    networkPassphrase: "Public Global Stellar Network ; September 2015",
  }),
  testnet: Object.freeze({
    id: "testnet", label: "Testnet", localPort: 3002,
    origin: "https://testnet.stellarchain.io",
    networkPassphrase: "Test SDF Network ; September 2015",
  }),
  futurenet: Object.freeze({
    id: "futurenet", label: "Futurenet", localPort: 3003,
    origin: "https://futurenet.stellarchain.io",
    networkPassphrase: "Test SDF Future Network ; October 2022",
  }),
});

/** @typedef {keyof typeof EXPLORER_NETWORKS} ExplorerNetworkId */

/** @param {string | undefined} [value] */
export function explorerNetwork(value) {
  const id = value || "mainnet";
  if (!Object.hasOwn(EXPLORER_NETWORKS, id)) throw new Error("Unknown Explorer network.");
  return EXPLORER_NETWORKS[/** @type {ExplorerNetworkId} */ (id)];
}

/** @param {string | undefined} [value] */
function siteOrigin(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if ((url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password &&
        url.pathname === "/" && !url.search && !url.hash) return url.origin;
  } catch {
    // Report the configuration contract without displaying the submitted value.
  }
  throw new Error("Explorer network URLs must be HTTP or HTTPS origins.");
}

export const EXPLORER_SITES = Object.freeze({
  mainnet: siteOrigin(process.env.NEXT_PUBLIC_EXPLORER_MAINNET_URL),
  testnet: siteOrigin(process.env.NEXT_PUBLIC_EXPLORER_TESTNET_URL),
  futurenet: siteOrigin(process.env.NEXT_PUBLIC_EXPLORER_FUTURENET_URL),
});
const configuredSites = Object.values(EXPLORER_SITES).filter(Boolean);
if (new Set(configuredSites).size !== configuredSites.length) throw new Error("Explorer networks require different browser origins.");

export const EXPLORER_NETWORK = explorerNetwork(process.env.NEXT_PUBLIC_EXPLORER_NETWORK);
export const IS_MAINNET = EXPLORER_NETWORK.id === "mainnet";
export const ORION_ORIGIN = EXPLORER_NETWORK.origin;

/** Preserve the current record and view while navigating to an independently configured deployment.
 * @param {ExplorerNetworkId} network
 * @param {string} currentUrl
 */
export function explorerNetworkLink(network, currentUrl) {
  const origin = EXPLORER_SITES[network];
  if (!origin) return null;
  const current = new URL(currentUrl);
  const target = new URL(origin);
  target.pathname = current.pathname;
  target.search = current.search;
  target.hash = current.hash;
  return target.href;
}
