import { expect, test } from "@playwright/test";

test("crawler metadata withholds impossible record identities and retains valid ledger aliases", async ({ request }) => {
  const headers = { "user-agent": "Twitterbot" };
  const impossible = [
    ["/ledgers/4294967296", "Ledger", "4,294,967,296"],
    ["/accounts/preview-copy-test", "Account", "preview-copy-test"],
    ["/transactions/not-a-transaction", "Transaction", "not-a-transaction"],
  ];
  for (const [path, label, id] of impossible) {
    const response = await request.get(path, { headers });
    const html = await response.text();
    const head = html.split("</head>")[0];
    expect(response.ok(), path).toBe(true);
    expect(head, path).toContain('<meta name="robots" content="noindex, follow"');
    expect(head, path).toContain(`<title>${label} not found — StellarChain</title>`);
    expect(head, path).not.toContain('<link rel="canonical"');
    for (const type of ['property="og:title"', 'name="twitter:title"'])
      expect(head, path).not.toContain(`<meta ${type} content="${label} ${id} — StellarChain"`);
  }

  const alias = "/ledgers/0000000123";
  const response = await request.get(alias, { headers });
  const head = (await response.text()).split("</head>")[0];
  expect(response.ok()).toBe(true);
  expect(head).toContain("<title>Ledger 123 — StellarChain</title>");
  expect(head).toMatch(/<link rel="canonical" href="https?:\/\/[^"]+\/ledgers\/0000000123"/);
  expect(head).not.toContain('<meta name="robots" content="noindex');
});

test("ledger cards share exact admission and accept a padded ledger alias", async ({ request }) => {
  const images = await Promise.all([4294967296, 0, 123, "0000000123"].map(async id => {
    const response = await request.get(`/ledgers/${id}/opengraph-image`);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toBe("image/png");
    return response.body();
  }));
  expect(images[0].equals(images[1])).toBe(true);
  expect(images[2].equals(images[3])).toBe(true);
  expect(images[0].equals(images[2])).toBe(false);
});
