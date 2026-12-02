const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Directory orders retired | StellarChain</title>
<main>
  <h1>Directory orders have been retired</h1>
  <p><a href="/directory">Browse the StellarChain Directory</a></p>
</main>
</html>`;

export function GET() {
  return new Response(page, {
    status: 410,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
