import { expect, test, type Page } from "@playwright/test";
import { EXPLORER_NETWORKS, EXPLORER_SITES } from "../../src/lib/orion-origin.mjs";

const view = "/network?view=identity#soroban-settings";
const marker = "stellarchain:network-isolation-test";
const networks = Object.values(EXPLORER_NETWORKS);

async function selectNetwork(page: Page, from: string, to: string) {
  const trigger = page.getByRole("banner").getByRole("button", { name: `Network: Stellar ${from}`, exact: true });
  await expect(trigger).toBeInViewport({ ratio: 1 });
  if (page.viewportSize()!.width < 1024) await trigger.tap();
  else await trigger.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu).not.toContainText(/read only/i);
  await expect(menu.getByRole("menuitemradio", { name: new RegExp(`^${from}`) })).toHaveAttribute("aria-checked", "true");
  const next = menu.getByRole("menuitemradio", { name: new RegExp(`^${to}`) });
  await expect(next).toBeEnabled();
  await next.click();
}

test("@live switches all three Orion networks while preserving the view and separating browser state", async ({ page }, info) => {
  test.skip(networks.some(network => !EXPLORER_SITES[network.id]), "Run against three configured Explorer origins.");
  test.setTimeout(90_000);
  if (info.project.name === "mobile") await page.setViewportSize({ width: 320, height: 720 });
  let previous: string | undefined;
  for (const network of [...networks, networks[0]]) {
    const url = new URL(view, EXPLORER_SITES[network.id]!).href;
    if (previous) await selectNetwork(page, previous, network.label);
    else await page.goto(url);
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("article", { name: "Network identity" })
      .getByText(network.networkPassphrase, { exact: true })).toBeVisible({ timeout: 25_000 });
    if (!previous) await page.evaluate(key => localStorage.setItem(key, "mainnet"), marker);
    else expect(await page.evaluate(key => localStorage.getItem(key), marker)).toBe(network.id === "mainnet" ? "mainnet" : null);
    previous = network.label;
  }
});
