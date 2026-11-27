// Read the adapter's explicit linker hint, never contract-provided shell text.
export function buildEnvironment(source, target) {
  const hints = [
    ...source.matchAll(
      /^\/\/ stellarchain-link-memory: (__stellarchain_memory_*)$/gm,
    ),
  ];
  if (hints.length > 1) throw new Error("Duplicate reconstruction build hints");
  const flags = hints.length
    ? ["-C", "link-arg=--export-memory=" + hints[0][1]]
    : [];
  return {
    ...process.env,
    CARGO_TARGET_DIR: target,
    CARGO_ENCODED_RUSTFLAGS: flags.join("\x1f"),
  };
}
