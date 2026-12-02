import { expect, test } from "@playwright/test";

const pages = [
  { topic: "getting-started", heading: "Getting started with Stellar", link: "Introduction to Stellar", href: "https://stellar.org/learn/intro-to-stellar" },
  { topic: "partners-ramps", heading: "Stellar on- and off-ramps", link: "Stellar Anchor Directory", href: "https://anchors.stellar.org/" },
  { topic: "project-1", heading: "0xAuth", link: "View the Stellar Community Fund project", href: "https://communityfund.stellar.org/project/0xauth-gfh" },
] as const;

const headers = { "user-agent": "Twitterbot/1.0" };

test("archived public resources have meaningful server-rendered destinations", async ({ request }) => {
  for (const { topic, heading, link, href } of pages) {
    const response = await request.get(`/resources/${topic}`, { headers });
    expect(response.status(), topic).toBe(200);
    const html = await response.text();
    expect(html).toContain(`${heading}</h1>`);
    expect(html).toContain(`href="${href}"`);
    expect(html).toContain(`>${link}</a>`);
    expect(html).toMatch(/<meta name="robots" content="[^"\n]*\bnoindex\b/);
  }
});

test("unknown archive topics and project IDs are missing for crawlers", async ({ request }) => {
  for (const topic of ["partners-admin", "project-999999999", "unpublished-resource"]) {
    const response = await request.get(`/resources/${topic}`, { headers });
    expect(response.status(), topic).toBe(404);
    expect(await response.text()).toContain("noindex");
  }
});
