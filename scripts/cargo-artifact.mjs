import { isAbsolute } from "node:path";

export function readCargoMessages(output, onText) {
  const messages = [];
  for (const line of (output ?? "").split("\n")) {
    if (!line) continue;
    try {
      messages.push(JSON.parse(line));
    } catch {
      onText?.(line);
    }
  }
  return messages;
}

/** Select the single report for a target in this invocation's Cargo JSON output. */
export function selectCargoArtifact(messages, { manifestPath, name, kind }) {
  const artifacts = messages.filter(message =>
    message?.reason === "compiler-artifact" &&
    message.manifest_path === manifestPath &&
    message.target?.name === name &&
    Array.isArray(message.target.kind) &&
    message.target.kind.includes(kind));
  return artifacts.length === 1 ? artifacts[0] : null;
}

/** A cdylib may also produce files such as rlib; only the reported WASM is used. */
export function cargoWasmPath(messages, { manifestPath, name }) {
  const artifact = selectCargoArtifact(messages, { manifestPath, name, kind: "cdylib" });
  const wasm = Array.isArray(artifact?.filenames)
    ? artifact.filenames.filter(name => typeof name === "string" && name.endsWith(".wasm"))
    : [];
  const [path] = wasm;
  if (wasm.length !== 1 || !isAbsolute(path))
    throw Error(`Cargo did not report exactly one WASM artifact for ${name}.`);
  return path;
}
