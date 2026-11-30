import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { MAX_EVIDENCE_BUNDLE_BYTES, summarizeEvidenceBundle, verifyEvidenceBundle } from "../src/lib/evidence-bundle.mjs";
import { EXPLORER_NETWORKS } from "../src/lib/orion-origin.mjs";
import { evidenceTransactionHash, fetchTransactionEvidence } from "./explorer-evidence-client.mjs";

/** @param {unknown} error */
function failure(error) {
  return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "Evidence could not be checked." }] };
}

serveStdio(() => {
  const server = new McpServer({ name: "stellarchain-evidence", version: "1.0.0" });
  server.registerTool("get_stellar_transaction_evidence", {
    title: "Get Stellar transaction evidence",
    description: "Fetch and validate a transaction receipt from the selected local StellarChain Explorer. Section states describe coverage.",
    inputSchema: z.strictObject({
      network: z.enum(Object.keys(EXPLORER_NETWORKS)),
      hash: z.string().regex(evidenceTransactionHash),
      includeBundle: z.boolean().optional().describe("Include exact source values and XDR in the structured response."),
    }),
    annotations: { readOnlyHint: true },
  }, async ({ network, hash, includeBundle }, { signal }) => {
    try {
      const bundle = await fetchTransactionEvidence(network, hash, { signal });
      const summary = summarizeEvidenceBundle(bundle);
      return { content: [{ type: "text", text: JSON.stringify(summary) }],
        structuredContent: includeBundle ? { ...summary, bundle } : summary };
    } catch (error) {
      return failure(error);
    }
  });

  server.registerTool("verify_stellar_evidence", {
    title: "Verify a Stellar evidence bundle",
    description: "Check the supplied JSON receipt's schema and SHA-256 digest offline. This establishes file integrity; chain provenance is a separate question.",
    inputSchema: z.strictObject({ bundle: z.string().max(MAX_EVIDENCE_BUNDLE_BYTES) }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ bundle }) => {
    try {
      const summary = summarizeEvidenceBundle(await verifyEvidenceBundle(bundle));
      return { content: [{ type: "text", text: JSON.stringify(summary) }], structuredContent: summary };
    } catch (error) {
      return failure(error);
    }
  });
  return server;
}, {
  transport: new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: MAX_EVIDENCE_BUNDLE_BYTES * 2 + 4096 }),
});
