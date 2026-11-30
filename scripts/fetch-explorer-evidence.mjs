import { fetchTransactionEvidence } from "./explorer-evidence-client.mjs";

try {
  if (process.argv.length !== 4) throw new Error("Usage: npm run evidence:fetch -- <mainnet|testnet|futurenet> <transaction-hash>");
  const bundle = await fetchTransactionEvidence(process.argv[2], process.argv[3]);
  process.stdout.write(JSON.stringify(bundle) + "\n");
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : "Evidence could not be fetched.") + "\n");
  process.exitCode = 1;
}
