import { execFileSync, spawnSync } from "node:child_process";
import { accessSync, closeSync, constants, mkdtempSync, openSync, readSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readCargoMessages, selectCargoArtifact } from "./cargo-artifact.mjs";

const name = "stellar-wasm-lifter";
const manifest = new URL("../tools/stellar-wasm-lifter/Cargo.toml", import.meta.url);

function checkLinuxExecutableFormat(executable) {
  if (process.platform !== "linux") return;
  // Linux can fall back to a shell when presented with an unknown format.
  const file = openSync(executable, "r");
  try {
    const prefix = Buffer.alloc(4);
    const length = readSync(file, prefix);
    const elf = length === 4 && prefix.readUInt32BE() === 0x7f454c46;
    const interpreter = length >= 2 && prefix.toString("ascii", 0, 2) === "#!";
    if (!elf && !interpreter) throw Error("Incompatible executable format.");
  } finally {
    closeSync(file);
  }
}

/** Builds the native lifter and returns the executable selected by this Cargo invocation. */
export function buildNativeLifter({ timeout, inheritDiagnostics = true } = {}) {
  const manifestPath = realpathSync(fileURLToPath(manifest));
  const result = spawnSync("cargo", [
    "build",
    "--locked",
    "--manifest-path", manifestPath,
    "--bin", name,
    "--message-format=json-render-diagnostics",
  ], {
    encoding: "utf8",
    stdio: [inheritDiagnostics ? "inherit" : "ignore", "pipe", inheritDiagnostics ? "inherit" : "pipe"],
    maxBuffer: 32 * 1024 * 1024,
    timeout,
  });

  const messages = readCargoMessages(result.stdout, inheritDiagnostics ? console.log : undefined);
  const artifact = selectCargoArtifact(messages, { manifestPath, name, kind: "bin" });

  if (result.error || result.status !== 0) {
    const diagnostics = result.stderr?.trim();
    if (diagnostics) throw Error(diagnostics);
    if (result.error) throw result.error;
    throw Error("Cargo failed to build " + name + " (" + (result.signal ?? "exit code " + result.status) + ").");
  }
  const executable = artifact?.executable;
  if (typeof executable !== "string" || !isAbsolute(executable))
    throw Error("Cargo did not report exactly one executable for " + name + ".");
  try {
    if (!statSync(executable).isFile()) throw Error("Expected a regular executable file.");
    accessSync(executable, constants.X_OK);
    checkLinuxExecutableFormat(executable);
  } catch (cause) {
    throw Error("Cargo reported an unavailable native lifter at " + executable + ".", { cause });
  }
  return executable;
}

/** Pass the bytes already verified by the caller to the native lifter. */
export function liftVerifiedWasm(lifter, mode, bytes, output, options) {
  const temporary = mkdtempSync(join(tmpdir(), "stellarchain-sdk-original-"));
  try {
    const input = join(temporary, "original.wasm");
    writeFileSync(input, bytes);
    execFileSync(lifter, [mode, input, output], options);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

/** An execFileSync failure can be evidence only after a process exited normally. */
export function nativeLifterExited(error) {
  return Number.isInteger(error?.status) && error.signal === null && error.code === undefined;
}
