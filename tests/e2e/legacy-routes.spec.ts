import { expect, test } from "@playwright/test";

const account = "GAI3GJ2Q3B35AOZJ36C4ANE3HSS4NK7WI6DNO4ZSHRAX6NG7BMX6VJER";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const hash = "a".repeat(64);

test("legacy record bookmarks redirect permanently and retain exact identity", async ({ request }) => {
  const redirects = [
    [`/address/${account}?tab=payments`, `/accounts/${account}?tab=payments`],
    [`/account?id=${account}`, `/accounts/${account}?id=${account}`],
    [`/accounts?id=${account}`, `/accounts/${account}?id=${account}`],
    ["/ledger?sequence=123", "/ledgers/123?sequence=123"],
    [`/transaction/${hash}`, `/transactions/${hash}`],
    [`/tx?hash=${hash}`, `/transactions/${hash}?hash=${hash}`],
    [`/liquidity-pool/${hash}`, `/liquidity-pools/${hash}`],
    ["/assets/XLM-native", "/assets/XLM"],
    [`/assets/USDC-${issuer}`, `/assets/USDC%3A${issuer}`],
    [`/markets/USDC-${issuer}`, `/assets/USDC%3A${issuer}`],
    [`/asset/USDC?issuer=${issuer}`, `/assets/USDC%3A${issuer}?issuer=${issuer}`],
    [`/graph/${account}`, `/accounts/${account}?tab=flow`],
    [`/investigate?address=${account}`, `/accounts/${account}?address=${account}`],
    [`/investigate?txHash=${hash}`, `/transactions/${hash}?txHash=${hash}`],
    [`/scam-flow?q=${hash}`, `/transactions/${hash}?q=${hash}`],
  ];

  for (const [old, expected] of redirects) {
    const response = await request.get(old, { maxRedirects: 0 });
    expect(response.status(), old).toBe(308);
    expect(response.headers().location, old).toBe(expected);
  }
});

test("legacy directory, analytics and resource entries each have a relevant destination", async ({ request }) => {
  const redirects = [
    ["/accounts/directory?q=anchor", "/directory?q=anchor&kind=account"],
    ["/known-accounts", "/directory?kind=account"],
    ["/statistics?range=7d", "/analytics?range=7d"],
    ["/charts/transactions", "/analytics"],
    ["/analytics/transactions", "/analytics"],
    ["/chart/transactions?range=7d", "/resources/chart-transactions?range=7d"],
    ["/partners/wallets", "/resources/partners-wallets"],
    ["/investigate", "/resources/account-investigation"],
    ["/accounts/directory/update", "/resources/directory-labels"],
    ["/learn", "/resources/learn"],
  ];

  for (const [old, expected] of redirects) {
    const response = await request.get(old, { maxRedirects: 0 });
    expect(response.status(), old).toBe(308);
    const location = new URL(response.headers().location, response.url());
    const destination = new URL(expected, response.url());
    expect(location.origin, old).toBe(destination.origin);
    location.searchParams.sort();
    destination.searchParams.sort();
    expect(location.href, old).toBe(destination.href);
  }
});

test("legacy checkout orders return a truthful retired response", async ({ request }) => {
  const response = await request.get("/accounts/directory/order/example-private-order");
  expect(response.status()).toBe(410);
  expect(response.headers()["x-robots-tag"]).toBe("noindex");
  expect(await response.text()).toContain("/directory");
});
