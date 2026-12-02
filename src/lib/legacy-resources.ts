import { EXPLORER_ROUTES as routes } from "./explorer-routes";
import { LEGACY_CHART_RESOURCES } from "./legacy-chart-resources";
import projectIndex from "./legacy-projects.json";

interface ResourceLink { title: string; href: string }
interface LegacyResource { title: string; description: string; links: readonly ResourceLink[] }

const ecosystem = { title: "Stellar ecosystem directory", href: "https://stellar.org/ecosystem" };
const communityFund = { title: "Stellar Community Fund projects", href: "https://communityfund.stellar.org/projects" };
const stellarWallets = { title: "Stellar wallet guide", href: "https://stellar.org/learn/wallets-to-store-send-and-receive-lumens" };
const developerDocs = { title: "Stellar developer documentation", href: "https://developers.stellar.org/docs" };
const search = { title: "Search Stellar accounts and records", href: routes.search.href };
const directory = { title: "StellarChain Directory", href: routes.directory.href };

const partnerResources = {
  "partners-wallets": {
    title: "Wallets in the Stellar ecosystem",
    description: "The previous wallet partner listing is archived. Find current wallet resources from the Stellar Development Foundation.",
    links: [stellarWallets, ecosystem],
  },
  "partners-exchanges": {
    title: "Exchanges in the Stellar ecosystem",
    description: "The previous exchange partner listing is archived. The ecosystem directory lists some exchange and custody providers. StellarChain Markets shows trading on the Stellar network.",
    links: [ecosystem, { title: "Explore Stellar markets", href: routes.markets.href }],
  },
  "partners-ramps": {
    title: "Stellar on- and off-ramps",
    description: "The previous ramp partner listing is archived. The Stellar Anchor Directory lists providers for deposits and withdrawals by region and asset.",
    links: [{ title: "Stellar Anchor Directory", href: "https://anchors.stellar.org/" }, ecosystem],
  },
  "partners-infrastructure": {
    title: "Stellar infrastructure resources",
    description: "The previous infrastructure partner listing is archived. Find technical documentation and independently operated services in the Stellar ecosystem.",
    links: [developerDocs, ecosystem, { title: "Stellar network status", href: routes.network.href }],
  },
  "partners-developer-tools": {
    title: "Stellar developer resources",
    description: "The previous developer partner listing is archived. Find maintained tools and documentation for building and inspecting Stellar applications.",
    links: [developerDocs, { title: "Stellar products and tools", href: "https://stellar.org/products-and-tools" }, { title: "StellarChain browser tools", href: routes.tools.href }],
  },
  "partners-advertising": {
    title: "Former StellarChain advertising program",
    description: "The previous advertising program and its placements are retired. The Stellar ecosystem directory covers projects and service providers building on the network.",
    links: [ecosystem],
  },
} satisfies Record<string, LegacyResource>;

const topics: Record<string, LegacyResource> = {
  projects: {
    title: "Stellar Community Fund project archive",
    description: "The previous StellarChain project directory is archived. Individual project bookmarks retain their Community Fund destinations.",
    links: [communityFund, ecosystem],
  },
  partners: {
    title: "Stellar ecosystem resources",
    description: "The previous StellarChain partner directory is archived. These resources cover its public categories.",
    links: [ecosystem, ...Object.entries(partnerResources).map(([key, page]) => ({ title: page.title, href: `/resources/${key}` }))],
  },
  "getting-started": {
    title: "Getting started with Stellar",
    description: "Choose your network and look up a public account address, transaction hash or asset. Check the record’s result and ledger time before using it as evidence.",
    links: [search, { title: "Introduction to Stellar", href: "https://stellar.org/learn/intro-to-stellar" }, { title: "Explore Stellar assets", href: routes.assets.href }],
  },
  wallets: {
    title: "Stellar wallets and explorer records",
    description: "Look up your public account address or a transaction hash from your wallet. Keep signing keys and recovery phrases in your wallet.",
    links: [search, stellarWallets],
  },
  learn: {
    title: "Learn how to read Stellar records",
    description: "An account holds balances and establishes trustlines. A transaction groups operations, and a closed ledger records the network state after processing those transactions.",
    links: [{ title: "Stellar learning resources", href: "https://stellar.org/learn" }, developerDocs, { title: "Browse live ledgers", href: routes.ledgers.href }, directory],
  },
  news: {
    title: "Stellar news sources",
    description: "The previous StellarChain news roundup is archived. The Stellar Development Foundation publishes current protocol, ecosystem and organization updates.",
    links: [{ title: "Stellar blog", href: "https://stellar.org/blog" }, { title: "Stellar press releases", href: "https://stellar.org/press" }],
  },
  "account-investigation": {
    title: "Investigate a Stellar account",
    description: "The previous Account Trust Checker and Wallet Track are archived. Search a public address, then use the account’s Activity and Flow views to examine records and counterparties. Directory labels include their source.",
    links: [search, directory],
  },
  "directory-labels": {
    title: "Stellar account and asset labels",
    description: "The previous directory label submission and update forms are retired. The StellarChain Directory shows public labels and their sources.",
    links: [directory, search],
  },
  ...partnerResources,
  ...LEGACY_CHART_RESOURCES,
};

const projects = new Map(projectIndex.projects.map(project => [project.id, project]));

export const legacyResourceTopicPattern = [
  ...Object.keys(topics),
  `project-(?:${[...projects.keys()].join("|")})`,
].join("|");

// Prebuild the public topic pages and the sole project path exported by v4.
// Other known project IDs use the same static snapshot on demand.
export const prerenderedLegacyResources = [...Object.keys(topics), "project-1"];

export function legacyResource(topic: string): LegacyResource | undefined {
  if (Object.hasOwn(topics, topic)) return topics[topic];
  if (!/^project-[1-9]\d{0,9}$/.test(topic)) return;
  const project = projects.get(Number(topic.slice("project-".length)));
  if (!project) return;
  return {
    title: project.name,
    description: `This bookmark refers to StellarChain project ${project.id} from the previous project directory. View its original Stellar Community Fund record for project and award details.`,
    links: [{ title: "View the Stellar Community Fund project", href: project.url }, communityFund],
  };
}
