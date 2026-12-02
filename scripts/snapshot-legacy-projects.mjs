// Refresh the original explorer's public project ID index with Node 24:
// node scripts/snapshot-legacy-projects.mjs > src/lib/legacy-projects.json
const source = "https://api.stellarchain.io/v1/projects";
const pageSize = 100;
const projects = new Map();

async function readPage(page) {
  const url = new URL(source);
  url.search = new URLSearchParams({ itemsPerPage: String(pageSize), page: String(page), "order[id]": "asc" });
  const response = await fetch(url, {
    headers: { accept: "application/ld+json" },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Legacy project page ${page} returned HTTP ${response.status}`);
  return response.json();
}

const firstPage = await readPage(1);
const { totalItems } = firstPage;
if (!Number.isSafeInteger(totalItems) || totalItems < 1 || totalItems > 2000) {
  throw new Error("Legacy project index has an invalid or unexpected project count");
}

for (let page = 1; page <= Math.ceil(totalItems / pageSize); page++) {
  const batch = page === 1 ? firstPage : await readPage(page);
  if (batch.totalItems !== totalItems || !Array.isArray(batch.member) ||
      batch.member.length !== Math.min(pageSize, totalItems - (page - 1) * pageSize)) {
    throw new Error(`Legacy project page ${page} does not match the expected count`);
  }
  for (const { id, name, sourceUrl } of batch.member) {
    if (!Number.isSafeInteger(id) || id < 1 || projects.has(id) || typeof name !== "string" || !name.trim() || name.length > 240 ||
        typeof sourceUrl !== "string" || !/^https:\/\/communityfund\.stellar\.org\/project\/[a-z\d-]+\/?$/i.test(sourceUrl)) {
      throw new Error(`Legacy project page ${page} contains an invalid ID, name or Community Fund URL`);
    }
    projects.set(id, { id, name: name.trim(), url: sourceUrl });
  }
}

const rows = [...projects.values()].sort((a, b) => a.id - b.id);
process.stdout.write(`{\n  "source": ${JSON.stringify(source)},\n  "projects": [\n${rows.map(row => `    ${JSON.stringify(row)}`).join(",\n")}\n  ]\n}\n`);
