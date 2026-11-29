import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, statSync, unlinkSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { fixtureDigest } from "./decompiler-fixture-manifest.mjs";

function destination(output, path, label = "SDK roundtrip") {
  const parts = path.split(sep);
  let ancestor = output;
  for (const part of parts.slice(0, -1)) {
    ancestor = join(ancestor, part);
    const stat = lstatSync(ancestor, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw Error(`Invalid ${label} output directory: ${ancestor}`);
  }
  const target = join(output, path);
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw Error(`Invalid ${label} output file: ${target}`);
  return { target, exists: Boolean(stat) };
}

function directoryEntry(path) {
  const canonical = realpathSync.native(path);
  const parent = statSync(dirname(canonical), { bigint: true });
  return `${parent.dev}:${parent.ino}/${basename(canonical)}`;
}

function retiredBinaries(output, unadmitted, previous) {
  const retired = [];
  for (const [path, name] of unadmitted) {
    const existing = destination(output, path);
    if (!existing.exists) continue;
    const old = previous.find(row => row?.name === name);
    if (old?.status !== "compiled" || fixtureDigest(readFileSync(existing.target)) !== old.rebuiltSha256)
      throw Error(`Cannot retire an unverified SDK roundtrip artifact: ${existing.target}`);
    retired.push({ ...existing, path, retire: true });
  }
  return retired;
}

const lifterFixtures = {
  label: "lifter fixtures", lockFile: ".lifter-fixtures-publish.lock", receiptFile: "build-results.json",
};
const faithfulRoundtrip = {
  label: "faithful roundtrip", lockFile: ".faithful-roundtrip-publish.lock", receiptFile: "results.json",
};
const contractRoundtrip = {
  label: "contract roundtrip", lockFile: ".contract-roundtrip-publish.lock", receiptFile: "results.json",
};

function lockEvidence(output, { label, lockFile }) {
  const lock = join(output, lockFile);
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === "EEXIST") throw Error(`Another ${label} operation has locked ${output}`);
    throw error;
  }
  return () => rmdirSync(lock);
}

async function withEvidenceLock(output, policy, run) {
  const release = lockEvidence(output, policy);
  try {
    return await run();
  } finally {
    release();
  }
}

function publishEvidence(staging, output, policy, { sdkResults = [], buildFailed = false, lockHeld = false, nestedReceipt, savedRecords = [] } = {}) {
  const { label, receiptFile } = policy;
  const release = lockHeld ? undefined : lockEvidence(output, policy);
  try {
    const protectedEntries = new Set(Array.from(savedRecords, directoryEntry));
    const writableDestination = path => {
      const entry = destination(output, path, label);
      if (protectedEntries.size && entry.exists && protectedEntries.has(directoryEntry(entry.target)))
        throw Error(`Contract roundtrip output would replace a saved Orion record: ${entry.target}`);
      return entry;
    };
    const receiptPaths = nestedReceipt ? [receiptFile, nestedReceipt] : [receiptFile];
    const receipts = receiptPaths.map(path => ({ ...writableDestination(path), path }));
    const [receipt] = receipts;
    if (buildFailed && receipt.exists) return false;
    const previous = sdkResults.length && receipt.exists ? JSON.parse(readFileSync(receipt.target, "utf8"))?.results : [];
    if (!Array.isArray(previous)) throw Error(`Invalid prior ${label} receipt: ${receipt.target}`);

    const unadmitted = new Map();
    for (const { name, status } of sdkResults) {
      if (status === "compiled") continue;
      unadmitted.set(join(name, "rebuilt.wasm"), name);
      unadmitted.set(join(name, "optimized", `sdk_roundtrip_${name}.wasm`), name);
    }
    const writes = readdirSync(staging, { recursive: true, withFileTypes: true })
      .filter(entry => !entry.isDirectory())
      .map(entry => {
        const source = join(entry.parentPath, entry.name);
        if (!entry.isFile()) throw Error(`Invalid generated ${label} file: ${source}`);
        return { path: relative(staging, source), source };
      })
      .filter(entry => !receiptPaths.includes(entry.path) && !unadmitted.has(entry.path))
      .map(entry => ({ ...entry, ...writableDestination(entry.path) }));
    const changes = [...writes, ...retiredBinaries(output, unadmitted, previous)];
    const backups = join(staging, ".previous");
    mkdirSync(backups);
    for (const [index, receipt] of receipts.entries()) receipt.backup = join(backups, `receipt-${index}`);
    for (const [index, change] of changes.entries()) {
      if (!change.exists) continue;
      change.backup = join(backups, String(index));
      copyFileSync(change.target, change.backup);
    }

    const applied = [];
    const hiddenReceipts = [];
    const publishedReceipts = [];
    try {
      // The published receipt must never advertise a mix of old and new files.
      for (const receipt of receipts) {
        if (!receipt.exists) continue;
        renameSync(receipt.target, receipt.backup);
        hiddenReceipts.push(receipt);
      }
      for (const change of changes) {
        if (change.retire) unlinkSync(change.target);
        else {
          mkdirSync(dirname(change.target), { recursive: true });
          renameSync(change.source, change.target);
        }
        applied.push(change);
      }
      // Each nested receipt is committed after its artifacts and before the parent receipt.
      for (const receipt of receipts.toReversed()) {
        renameSync(join(staging, receipt.path), receipt.target);
        publishedReceipts.push(receipt);
      }
    } catch (error) {
      try {
        for (const receipt of publishedReceipts.reverse()) renameSync(receipt.target, join(staging, receipt.path));
        for (const change of applied.reverse()) {
          if (!change.retire) renameSync(change.target, change.source);
          if (change.backup) renameSync(change.backup, change.target);
        }
        for (const receipt of hiddenReceipts.reverse()) renameSync(receipt.backup, receipt.target);
      } catch (rollback) {
        const failure = Error(`${label} rollback failed. Retained recovery files in ${staging}`, {
          cause: new AggregateError([error, rollback]),
        });
        failure.recoveryDirectory = staging;
        throw failure;
      }
      throw error;
    }
    return true;
  } finally {
    release?.();
  }
}

export function publishSdkRoundtrip(staging, output, sdkResults, buildFailed) {
  return publishEvidence(staging, output, {
    label: "SDK roundtrip", lockFile: ".sdk-roundtrip-publish.lock", receiptFile: "results.json",
  }, { sdkResults, buildFailed });
}

export function withLifterFixtureLocks(cache, output, run) {
  return withEvidenceLock(cache, lifterFixtures, cache === output ? run : () => withEvidenceLock(output, lifterFixtures, run));
}

export function publishLifterFixtures(staging, output) {
  publishEvidence(staging, output, lifterFixtures, { lockHeld: true });
}

export function withFaithfulRoundtripLock(output, run) {
  return withEvidenceLock(output, faithfulRoundtrip, run);
}

export function publishFaithfulRoundtrip(staging, output, includeFixtures) {
  const nestedReceipt = includeFixtures ? join("fixtures", lifterFixtures.receiptFile) : undefined;
  const release = includeFixtures ? lockEvidence(join(output, "fixtures"), lifterFixtures) : undefined;
  try {
    publishEvidence(staging, output, faithfulRoundtrip, { lockHeld: true, nestedReceipt });
  } finally {
    release?.();
  }
}

export function withContractRoundtripLock(output, run) {
  return withEvidenceLock(output, contractRoundtrip, run);
}

export function publishContractRoundtrip(staging, output, savedRecords, preservePrevious) {
  return publishEvidence(staging, output, contractRoundtrip, { lockHeld: true, savedRecords, buildFailed: preservePrevious });
}
