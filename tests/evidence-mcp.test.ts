import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createEvidenceBundle } from "../src/lib/evidence-bundle.mjs";

test("the local MCP exposes only read-only fetching and offline verification over stdio", { timeout: 10_000 }, async t => {
  const entry = fileURLToPath(new URL("../scripts/serve-explorer-evidence.mjs", import.meta.url));
  const child = spawn(process.execPath, [entry], { stdio: ["pipe", "pipe", "pipe"] });
  const exited = once(child, "exit");
  let stderr = "";
  child.stderr.on("data", data => { stderr += data; });
  const lines = createInterface({ input: child.stdout });
  t.after(() => {
    lines.close();
    if (child.exitCode === null) child.kill();
  });

  const replies = lines[Symbol.asyncIterator]();
  let id = 0;
  const send = (method: string, params: object, request?: number) => {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params, id: request }) + "\n");
  };
  const rpc = async (method: string, params: object) => {
    send(method, params, ++id);
    const { value } = await replies.next();
    assert.ok(value, `Expected response to ${method}: ${stderr}`);
    const response = JSON.parse(value);
    assert.equal(response.id, id);
    return response;
  };
  const initialized = await rpc("initialize", {
    protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "receipt-test", version: "1.0.0" },
  });
  assert.equal(initialized.result.serverInfo.name, "stellarchain-evidence");
  send("notifications/initialized", {});
  const listed = await rpc("tools/list", {});
  assert.deepEqual(listed.result.tools.map((tool: { name: string; annotations: { readOnlyHint: boolean } }) => [tool.name, tool.annotations.readOnlyHint]), [
    ["get_stellar_transaction_evidence", true], ["verify_stellar_evidence", true],
  ]);

  const subject = "f".repeat(64);
  const receipt = await createEvidenceBundle({
    network: "mainnet", history: null, kind: "transaction", subject,
    sections: [{ name: "Fee", state: "recorded", path: `/transactions/${subject}`, representation: "json", data: { fee: "100" } }],
  });
  const verify = (bundle: string) => rpc("tools/call", { name: "verify_stellar_evidence", arguments: { bundle } });
  const checked = await verify(JSON.stringify(receipt));
  assert.deepEqual(checked.result.structuredContent, { format: receipt.format, network: "mainnet", history: null,
    kind: "transaction", subject, sha256: receipt.sha256, receiptId: receipt.receiptId, receiptSubject: subject,
    attachments: receipt.attachments, sections: [{ name: "Fee", path: `/transactions/${subject}`, state: "recorded" }] });
  const altered = await verify(JSON.stringify(receipt).replace('"100"', '"200"'));
  assert.equal(altered.result.isError, true);
  assert.match(altered.result.content[0].text, /digest/i);

  const invalid = await rpc("tools/call", { name: "get_stellar_transaction_evidence",
    arguments: { network: "mainnet", hash: subject, origin: "http://example.invalid/" } });
  assert.ok(invalid.error || invalid.result?.isError);
  child.stdin.end();
  assert.deepEqual(await exited, [0, null]);
});
