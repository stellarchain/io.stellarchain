import { EXPLORER_ROUTES as routes } from "./explorer-routes";
import { LEGACY_CHART_SLUGS } from "./legacy-chart-resources";

const account = "G[A-Z2-7]{55}";
const contract = "C[A-Z2-7]{55}";
const digest = "[A-Fa-f0-9]{64}";
const sequence = "[0-9]{1,10}";
const assetCode = "[A-Za-z0-9]{1,12}";

const moved = (source: string, destination: string) => ({ source, destination, permanent: true as const });
const withQuery = (source: string, destination: string, key: string, value: string) => ({
  ...moved(source, destination),
  has: [{ type: "query" as const, key, value }],
});

/** The old singular pages accepted both path and query-only record links. */
const recordFamilies = [
  { aliases: ["/account", "/address"], target: routes.accounts.href, key: "id", pattern: account },
  { aliases: ["/contract"], target: routes.contracts.href, key: "id", pattern: contract },
  { aliases: ["/ledger"], target: routes.ledgers.href, key: "sequence", pattern: sequence },
  { aliases: ["/liquidity-pool"], target: routes.liquidityPools.href, key: "id", pattern: digest },
  { aliases: ["/transaction", "/tx"], target: routes.transactions.href, key: "hash", pattern: digest },
];

const partners = ["wallets", "exchanges", "ramps", "infrastructure", "developer-tools", "advertising"];
const resources = ["projects", "partners", "getting-started", "wallets", "learn", "news"];
const legacyAssetHome = ["/asset", `/asset/:previous(${assetCode})`];
const investigations = [
  { bases: ["/investigate", "/investigate/:previous"], target: "/accounts/:id" },
  { bases: ["/scam-flow"], target: "/accounts/:id?tab=flow" },
];

/** Public URL formats from the October 2026 StellarChain release. */
export const legacyRedirects = [
  moved("/markets/sdex/:base/:counter", "/markets/:base/:counter"),
  ...recordFamilies.flatMap(({ aliases, target, key, pattern }) => [
    ...[target, ...aliases].map(alias => withQuery(alias, `${target}/:id`, key, `(?<id>${pattern})`)),
    ...aliases.flatMap(alias => [
      withQuery(`${alias}/:previous`, `${target}/:id`, key, `(?<id>${pattern})`),
      moved(`${alias}/:id`, `${target}/:id`),
      moved(alias, target),
    ]),
  ]),
  moved("/accounts/directory", "/directory?kind=account"),
  moved("/known-accounts", "/directory?kind=account"),
  moved("/accounts/directory/update", "/resources/directory-labels"),
  moved("/add-label", "/resources/directory-labels"),
  withQuery("/assets", "/assets/XLM", "id", "[Xx][Ll][Mm]-native"),
  withQuery("/assets", "/assets/:code%3A:issuer", "id", `(?<code>${assetCode})-(?<issuer>${account})`),
  ...legacyAssetHome.map(source => ({
    ...moved(source, "/assets/:code%3A:issuer"),
    has: [
      { type: "query" as const, key: "code", value: `(?<code>${assetCode})` },
      { type: "query" as const, key: "issuer", value: `(?<issuer>${account})` },
    ],
  })),
  ...legacyAssetHome.map(source => withQuery(source, "/assets/XLM", "code", "(?<native>[Xx][Ll][Mm])")),
  withQuery(`/asset/:code(${assetCode})`, "/assets/:code%3A:issuer", "issuer", `(?<issuer>${account})`),
  ...["/asset", "/assets", "/markets"].flatMap(base => [
    moved(`${base}/:native([Xx][Ll][Mm]-native)`, "/assets/XLM"),
    moved(`${base}/:code(${assetCode})-:issuer(${account})`, "/assets/:code%3A:issuer"),
  ]),
  ...legacyAssetHome.map(source => withQuery(source, "/search?q=:code", "code", `(?<code>${assetCode})`)),
  ...["/asset", "/markets"].flatMap(base => [
    moved(`${base}/:native([Xx][Ll][Mm])`, "/assets/XLM"),
    moved(`${base}/:code(${assetCode})`, "/search?q=:code"),
  ]),
  moved("/asset", "/assets"),
  moved("/statistics", routes.analytics.href),
  moved("/chart", routes.analyticsMetrics.href),
  moved("/charts", routes.analytics.href),
  moved("/price", routes.analytics.href),
  ...LEGACY_CHART_SLUGS.flatMap(slug => [
    moved(`/chart/${slug}`, `/resources/chart-${slug}`),
    ...["/analytics", "/charts", "/price"].map(base => moved(`${base}/${slug}`, routes.analytics.href)),
  ]),
  ...["/graph", "/graph/:previous"].map(base => withQuery(base, "/accounts/:id?tab=flow", "address", `(?<id>${account})`)),
  moved(`/graph/:id(${account})`, "/accounts/:id?tab=flow"),
  withQuery("/investigate/:previous", "/accounts/:id", "address", `(?<id>${account})`),
  moved(`/investigate/:id(${account})`, "/accounts/:id"),
  moved(`/investigate/:id(${digest})`, "/transactions/:id"),
  ...investigations.flatMap(({ bases, target }) => bases.flatMap(base => [
    withQuery(base, target, "address", `(?<id>${account})`),
    withQuery(base, target, "q", `(?<id>${account})`),
    withQuery(base, "/transactions/:id", "q", `(?<id>${digest})`),
    withQuery(base, "/transactions/:id", "txHash", `(?<id>${digest})`),
  ])),
  ...["/graph", "/investigate", "/scam-flow"].map(base => moved(base, "/resources/account-investigation")),
  ...resources.map(topic => moved(`/${topic}`, `/resources/${topic}`)),
  ...partners.map(category => moved(`/partners/${category}`, `/resources/partners-${category}`)),
  withQuery("/projects/:previous", "/resources/project-:id", "id", "(?<id>[0-9]+)"),
  moved("/projects/:id([0-9]+)", "/resources/project-:id"),
  moved("/projects/:name-:id([0-9]+)", "/resources/project-:id"),
];
