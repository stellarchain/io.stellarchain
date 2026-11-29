function indexPrograms(programs) {
  if (!Array.isArray(programs) || !programs.length)
    throw Error("Frozen corpus must contain programs.");
  const byHash = new Map();
  for (const program of programs) {
    const hash = program?.hash;
    if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash))
      throw Error("Invalid frozen corpus program hash.");
    if (byHash.has(hash)) throw Error("Frozen corpus has a duplicate program hash: " + hash);
    byHash.set(hash, program);
  }
  return byHash;
}

/** Match the same frozen programs and SDK rebuild coverage before comparing artifacts. */
export function pairFrozenRebuilds(current, previous) {
  const currentPrograms = indexPrograms(current);
  const previousPrograms = indexPrograms(previous);
  if (currentPrograms.size !== previousPrograms.size) throw Error("Corpus identity changed.");

  const pairs = [];
  let sdkBuilds = 0;
  for (const [hash, program] of currentPrograms) {
    const before = previousPrograms.get(hash);
    if (!before || !Array.isArray(program.addresses) ||
        JSON.stringify(program.addresses) !== JSON.stringify(before.addresses))
      throw Error("Corpus identity changed: " + hash);
    const functions = program.decompilation?.sdk?.functions;
    if (!Array.isArray(functions) || JSON.stringify(functions) !== JSON.stringify(before.decompilation?.sdk?.functions))
      throw Error("Recovery coverage changed: " + hash);
    const compiled = program.sdkBuild?.exitCode === 0;
    if (compiled !== (before.sdkBuild?.exitCode === 0))
      throw Error("SDK build coverage changed: " + hash);
    if (compiled) sdkBuilds++;
    pairs.push({ program, compiled });
  }
  if (!sdkBuilds) throw Error("No comparable SDK rebuilds.");
  return pairs;
}
