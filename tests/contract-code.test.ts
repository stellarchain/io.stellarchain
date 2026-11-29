import { test } from "node:test";
import assert from "node:assert/strict";
import * as contracts from "../src/lib/contract-detail";
const id = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const hash = "93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476";

test("deployed WASM is identity checked and hashed without executing the module", async () => {
  assert.equal(typeof contracts.decodeContractCode, "function");
  const data = await contracts.decodeContractCode(
    {
      contract_id: id,
      executable_type: "wasm",
      wasm_hash: hash,
      wasm_size_bytes: 8,
      wasm_base64: "AGFzbQEAAAA=",
    },
    id,
    hash,
  );
  assert.equal(data.bytes.length, 8);
  assert.equal(data.hash, hash);
  assert.deepEqual(data.exports, []);
  await assert.rejects(
    () =>
      contracts.decodeContractCode(
        {
          contract_id: id,
          wasm_hash: hash,
          wasm_base64: "AGFzbQEAAAA=",
          wasm_size_bytes: 7,
        },
        id,
        hash,
      ),
    /size/i,
  );
  await assert.rejects(
    () =>
      contracts.decodeContractCode(
        { contract_id: id, executable_type: "stellar_asset" },
        id,
        hash,
      ),
    /executable/i,
  );
  await assert.rejects(
    () =>
      contracts.decodeContractCode(
        { contract_id: "wrong", wasm_base64: "AGFzbQEAAAA=", wasm_hash: hash },
        id,
        hash,
      ),
    /identity/i,
  );
  await assert.rejects(
    () =>
      contracts.decodeContractCode(
        {
          contract_id: id,
          wasm_base64: "AGFzbQEAAAA=",
          wasm_hash: "0".repeat(64),
        },
        id,
        hash,
      ),
    /hash/i,
  );
});
test("compiled bytecode must not be shown as published Rust source", async () => {
  assert.equal(typeof contracts.validateContractSource, "function");
  const unavailable = contracts.validateContractSource(
    { contract_id: id, status: "unavailable" },
    id,
    hash,
  );
  assert.equal(unavailable.status, "unavailable");
  assert.deepEqual(unavailable.files, []);
  const source = contracts.validateContractSource(
    {
      contract_id: id,
      status: "published",
      files: [
        { path: "src/lib.rs", content: "fn main() {}", language: "rust" },
      ],
      verification: { status: "exact", wasm_hash: "0".repeat(64) },
    },
    id,
    hash,
  );
  assert.equal(source.verified, false);
  assert.equal(source.files[0].content, "fn main() {}");
  const attestation = {
    status: "exact",
    wasm_hash: hash,
    reproducible: true,
    compiler: "MOCK test compiler",
    verified_at: "2026-11-07T00:00:00Z",
    source_digest: "a".repeat(64),
  };
  assert.equal(
    contracts.validateContractSource(
      { ...source, contract_id: id, verification: attestation },
      id,
      hash,
    ).verified,
    true,
  );
  assert.equal(
    contracts.validateContractSource(
      {
        ...source,
        contract_id: id,
        verification: { ...attestation, reproducible: false },
      },
      id,
      hash,
    ).verified,
    false,
  );
  assert.throws(
    () =>
      contracts.validateContractSource(
        {
          contract_id: id,
          status: "pending",
          files: [{ path: "a.rs", content: "untrusted" }],
        },
        id,
        hash,
      ),
    /status/i,
  );
  assert.throws(
    () =>
      contracts.validateContractSource(
        {
          contract_id: id,
          status: "published",
          files: [
            { path: "a.rs", content: "a" },
            { path: "a.rs", content: "b" },
          ],
        },
        id,
        hash,
      ),
    /duplicate/i,
  );
});

test("unverified source registry records remain unavailable for source inspection", () => {
  const source = contracts.validateContractSource(
    {
      contract_id: id,
      status: "unverified",
      files: [{ path: "src/lib.rs", content: "untrusted supplied content" }],
      verification: {
        status: "exact",
        wasm_hash: hash,
        reproducible: true,
        compiler: "MOCK test compiler",
        verified_at: "2026-11-07T00:00:00Z",
        source_digest: "a".repeat(64),
      },
    },
    id,
    hash,
  );
  assert.equal(source.status, "unverified");
  assert.equal(source.verified, false);
  assert.equal(source.verification, undefined);
  assert.deepEqual(source.files, []);
  assert.throws(
    () => contracts.validateContractSource({ contract_id: "wrong", status: "unverified" }, id, hash),
    /identity/i,
  );
});

test("source provenance keeps Orion's hash claim separate from a reproducible build record", () => {
  const repository = "https://github.com/example/contract";
  const commit = "a".repeat(40);
  const record = {
    contract_id: id,
    status: "published",
    files: [{ path: "src/lib.rs", content: "fn main() {}" }],
    wasm_hash: hash,
    verified: true,
    build_hash_match: true,
    repository,
    commit,
    rust_version: "1.93.0",
    soroban_sdk_version: "26.0.0",
  };
  const reported = contracts.validateContractSource(record, id, hash);
  assert.equal(reported.provenance?.buildMatch, "reported");
  assert.equal(reported.provenance?.repository, repository);
  assert.equal(reported.provenance?.commit, commit);
  assert.equal(reported.provenance?.commitUrl, repository + "/commit/" + commit);
  assert.equal(reported.provenance?.compiler, "1.93.0");
  assert.equal(reported.provenance?.sdkVersion, "26.0.0");

  const verification = {
    status: "exact",
    wasm_hash: hash,
    reproducible: true,
    compiler: "rustc 1.93.0",
    verified_at: "2026-11-29T10:00:00Z",
    source_digest: "b".repeat(64),
  };
  const exact = contracts.validateContractSource({ ...record, verification }, id, hash);
  assert.equal(exact.provenance?.buildMatch, "reproducible");
  assert.equal(exact.provenance?.sourceDigest, verification.source_digest);
  assert.equal(exact.provenance?.verifiedAt, verification.verified_at);

  const stale = contracts.validateContractSource({ ...record, verification, wasm_hash: "0".repeat(64) }, id, hash);
  assert.equal(stale.verified, false);
  assert.equal(stale.provenance, undefined);
  assert.equal(contracts.validateContractSource(record, id).provenance, undefined);

  const badEvidence = contracts.validateContractSource({
    ...record,
    verified: false,
    repository: "https://github.com@elsewhere.example/contract",
    commit: "main",
    verification: { ...verification, verified_at: "2026" },
  }, id, hash);
  assert.equal(badEvidence.provenance?.buildMatch, "unconfirmed");
  assert.equal(badEvidence.provenance?.repository, undefined);
  assert.equal(badEvidence.provenance?.commitUrl, undefined);
  assert.equal(badEvidence.provenance?.sourceDigest, undefined);
});
