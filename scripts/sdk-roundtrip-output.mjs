import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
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

function publishEvidence(staging, output, { label, lockFile, receiptFile, sdkResults = [], buildFailed = false }) {
  const lock = join(output, lockFile);
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === "EEXIST") throw Error(`Another ${label} is publishing to ${output}`);
    throw error;
  }
  try {
    const receipt = destination(output, receiptFile, label);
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
      .filter(entry => entry.path !== receiptFile && !unadmitted.has(entry.path))
      .map(entry => ({ ...entry, ...destination(output, entry.path, label) }));
    const changes = [...writes, ...retiredBinaries(output, unadmitted, previous)];
    const backups = join(staging, ".previous");
    mkdirSync(backups);
    const receiptBackup = join(backups, receiptFile);
    for (const [index, change] of changes.entries()) {
      if (!change.exists) continue;
      change.backup = join(backups, String(index));
      copyFileSync(change.target, change.backup);
    }

    const applied = [];
    let receiptHidden = false;
    try {
      // The published receipt must never advertise a mix of old and new files.
      if (receipt.exists) {
        renameSync(receipt.target, receiptBackup);
        receiptHidden = true;
      }
      for (const change of changes) {
        if (change.retire) unlinkSync(change.target);
        else {
          mkdirSync(dirname(change.target), { recursive: true });
          renameSync(change.source, change.target);
        }
        applied.push(change);
      }
      renameSync(join(staging, receiptFile), receipt.target);
    } catch (error) {
      try {
        for (const change of applied.reverse()) {
          if (change.backup) renameSync(change.backup, change.target);
          else unlinkSync(change.target);
        }
        if (receiptHidden) renameSync(receiptBackup, receipt.target);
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
    rmdirSync(lock);
  }
}

export function publishSdkRoundtrip(staging, output, sdkResults, buildFailed) {
  return publishEvidence(staging, output, {
    label: "SDK roundtrip", lockFile: ".sdk-roundtrip-publish.lock", receiptFile: "results.json", sdkResults, buildFailed,
  });
}

export function publishLifterFixtures(staging, output) {
  publishEvidence(staging, output, {
    label: "lifter fixtures", lockFile: ".lifter-fixtures-publish.lock", receiptFile: "build-results.json",
  });
}
