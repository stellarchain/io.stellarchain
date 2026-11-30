import { open } from "node:fs/promises";
import { constants } from "node:fs";
import { MAX_EVIDENCE_BUNDLE_BYTES, summarizeEvidenceBundle, verifyEvidenceBundle } from "../src/lib/evidence-bundle.mjs";

try {
  if (process.argv.length !== 3) throw new Error("Usage: npm run evidence:verify -- <receipt.json>");
  const file = await open(process.argv[2], constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_EVIDENCE_BUNDLE_BYTES) throw new Error("Expected a regular evidence file of at most 2 MiB.");
    const bytes = new Uint8Array(MAX_EVIDENCE_BUNDLE_BYTES + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, null);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > MAX_EVIDENCE_BUNDLE_BYTES) throw new Error("Evidence file exceeds its size limit.");
    const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset));
    const bundle = await verifyEvidenceBundle(source);
    process.stdout.write(JSON.stringify(summarizeEvidenceBundle(bundle), null, 2) + "\n");
  } finally {
    await file.close();
  }
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : "Evidence verification failed.") + "\n");
  process.exitCode = 1;
}
