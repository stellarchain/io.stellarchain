/** Select the single report for a target in this invocation's Cargo JSON output. */
export function selectCargoArtifact(output, { manifestPath, name, kind }, onText) {
  const artifacts = [];
  for (const line of (output ?? "").split("\n")) {
    if (!line) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      onText?.(line);
      continue;
    }
    if (
      message?.reason === "compiler-artifact" &&
      message.manifest_path === manifestPath &&
      message.target?.name === name &&
      Array.isArray(message.target.kind) &&
      message.target.kind.includes(kind)
    ) artifacts.push(message);
  }
  return artifacts.length === 1 ? artifacts[0] : null;
}
