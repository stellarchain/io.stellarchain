import { spawnSync } from "node:child_process";
import { accessSync, closeSync, constants, openSync, readSync, realpathSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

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

  const executables = [];
  for (const line of (result.stdout ?? "").split("\n")) {
    if (!line) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      if (inheritDiagnostics) console.log(line);
      continue;
    }
    if (
      message?.reason === "compiler-artifact" &&
      message.manifest_path === manifestPath &&
      message.target?.name === name &&
      Array.isArray(message.target.kind) &&
      message.target.kind.includes("bin")
    ) {
      executables.push(message.executable);
    }
  }

  if (result.error || result.status !== 0) {
    const diagnostics = result.stderr?.trim();
    if (diagnostics) throw Error(diagnostics);
    if (result.error) throw result.error;
    throw Error("Cargo failed to build " + name + " (" + (result.signal ?? "exit code " + result.status) + ").");
  }
  const [executable] = executables;
  if (executables.length !== 1 || typeof executable !== "string" || !isAbsolute(executable))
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

/** An execFileSync failure can be evidence only after a process exited normally. */
export function nativeLifterExited(error) {
  return Number.isInteger(error?.status) && error.signal === null && error.code === undefined;
}
