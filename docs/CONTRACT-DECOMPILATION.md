# Local contract decompilation

The [shipped manifest](../public/decompiler/manifest.json) names the active
engine, its binary SHA-256, its byte count, its Rust source digest and the
third-party notice digest. Use
`node scripts/build-decompiler.mjs --check` to check that release against the
checkout. Historical reports refer to the engine and fixture versions recorded
in those reports.

## Product

Contract → Code opens **Decompiled** for uploaded WASM. **Source code** and
**Deployed WASM** are separate tabs, including the `?artifact=source` and
`?artifact=wasm` links. Legacy `?format=…` links open the deployed artifact.
Built-in Stellar Asset Contracts use the native implementation state.

- **Deployed WASM** comes from Orion. The viewer checks the contract identity,
  SHA-256 and any reported size. It checks against the contract summary's hash
  when available. The download contains the checked bytes as `<sha256>.wasm`.
- **Source code** shows published files when Orion supplies them. The viewer
  distinguishes Orion's reported build hash match from its reproducible-build
  record. Source provenance must agree with the checked artifact hash.
- **Decompiled** runs locally and shows Experimental Rust. It reports SDK
  recovery by method and exposes the instruction reconstruction. Stop
  terminates the worker. Re-run ignores saved results. The
  [source viewer](../src/components/explorer/source-viewer.tsx) supports line
  links, an outline, Find, Copy and Download.

Artifact identity, published source provenance, build reproducibility and
observed behavior are separate evidence. Recompiling a reconstruction tests
compilability. Local host comparisons test behavior for the inputs exercised.

## Implementation

The [code view](../src/components/explorer/contract-code.tsx) and
[compare view](../src/components/explorer/contract-compare.tsx) use the
[decompiler hook](../src/hooks/use-contract-decompiler.ts). Its
[module worker](../public/decompiler/worker.js) checks both the engine digest
and the contract hash. The [runtime](../public/decompiler/runtime.mjs)
instantiates the checked decompiler engine and passes the contract bytes as
data. The deployed contract is parsed without execution.

The worker keeps at most eight IndexedDB results. The cache key includes the
contract hash, engine version and engine artifact identity. The worker
validates cached output before reuse. Progress reports download bytes and
reconstruction stages, including the count of export entry points during
linking. The hook cancels superseded runs and enforces a 45-second timeout.
The worker accepts up to 3 MiB of input, and the
[WASM linker configuration](../tools/soroban-auditor/.cargo/config.toml)
caps engine linear memory at 256 MiB.

The [owned-buffer ABI](../tools/soroban-auditor/src/browser.rs) delegates to
[Stellar WASM Lifter](../tools/stellar-wasm-lifter/src/lib.rs) for Stellar ABI
handling, instruction reconstruction and strict SDK recovery. The lifter uses
vendored [wasm2rs](../tools/wasm2rs/ADAPTATIONS.md) for generic WASM lowering.
The [auditor adaptations](../tools/soroban-auditor/ADAPTATIONS.md) record the
upstream source and the retained heuristic path, which stays separate from the
browser reconstruction.

## Build and upkeep

Use the Node version in [`.nvmrc`](../.nvmrc). Ordinary `npm ci`,
`npm run build` and `npm start` use the shipped engine, so they need the
application's Node dependencies. The production build runs the artifact check
before Next.js. The artifact check is also a standalone Node command.
It compares the shipped license with the auditor's source license and checks
the notice bundle against the release manifest.

```sh
node scripts/build-decompiler.mjs --check
```

The [generator](../scripts/build-decompiler.mjs) checks the content-addressed
filename, binary digest and size, Rust source digest, required WASM exports,
and presence of licensing text. Active release validation and publication
also check that the compiled module's imports match the browser worker's
`env.report_progress` function. An import-free module is valid. The build-only
[retained inventory](../public/decompiler/retained-engines.json) lists the full
SHA-256 digest of each older engine. The build requires every listed engine to
exist at its content-addressed URL with the exact bytes, and reports engine
files outside the active manifest and retained inventory. This check works
from a source archive without Git. For an engine change, regenerate from the
repository root with the
[pinned Linux arm64 builder](../scripts/decompiler-builder.Dockerfile).
The builder fixes the toolchain image and uses stable container paths for
the Rust crates and Cargo output.

```sh
docker build --platform linux/arm64 --tag stellarchain-decompiler - < scripts/decompiler-builder.Dockerfile
docker run --rm --platform linux/arm64 \
  --mount "type=bind,source=$PWD/tools,target=/workspace/tools,readonly" \
  --mount "type=bind,source=$PWD/scripts/build-decompiler.mjs,target=/workspace/scripts/build-decompiler.mjs,readonly" \
  --mount "type=bind,source=$PWD/scripts/cargo-artifact.mjs,target=/workspace/scripts/cargo-artifact.mjs,readonly" \
  --mount "type=bind,source=$PWD/public/decompiler,target=/workspace/public/decompiler" \
  stellarchain-decompiler
node scripts/build-decompiler.mjs --check
```

For native development, the generator also runs with the tested Rust toolchain.
The pinned builder remains the publication recipe because a native build can
produce different bytes.

```sh
rustup toolchain install 1.97.1 --profile minimal
rustup target add wasm32-unknown-unknown --toolchain 1.97.1
RUSTUP_TOOLCHAIN=1.97.1 npm run build:decompiler
```

The generator builds with the Cargo lockfile and uses the WASM artifact reported
for the release build. It collects notices from Cargo metadata and publishes the
engine, notices and updated inventory before switching the manifest. Under its
exclusive lock it retains the previously active engine and preserves the bytes
at every existing engine URL. It restores replaced files after a caught write
failure. If the process
ends abruptly or rollback fails, check the retained staging files and release
before starting another publication. Include the hash-named
engine, manifest, retained inventory, [license](../public/decompiler/LICENSE.txt) and
[third-party notices](../public/decompiler/THIRD-PARTY-NOTICES.txt) with the
source changes. Retain existing hash-named engines for open application
versions that still refer to them. The PR standards check rejects deleting or
moving a published engine even when the inventory changes in the same PR.
Retirement requires a separate support decision; decision 260 in
[DECISIONS.md](architecture/DECISIONS.md) proposes a 30-day window, under which
no retained engine is removable before 2026-12-29. The
[lifter notice](../tools/stellar-wasm-lifter/NOTICE) records the Stellar protocol
definitions and vendored lowering sources.

## Roundtrip and host evidence

The application suite checks the [tracked decompiler fixtures](../tests/fixtures/decompiler/README.md)
before running the contract and shipped-engine tests. The following native
suites are pinned to the toolchain used by the repository CI.

```sh
npm test
RUSTUP_TOOLCHAIN=1.97.1 cargo test --locked --manifest-path tools/soroban-auditor/Cargo.toml
RUSTUP_TOOLCHAIN=1.97.1 cargo test --locked --manifest-path tools/stellar-wasm-lifter/Cargo.toml
```

For browser changes, follow the [Playwright setup](CONTRIBUTING.md#validation)
and run the focused artifact and generated-source journeys.

```sh
npm run test:e2e -- tests/e2e/contract-code.spec.ts tests/e2e/source-viewer.spec.ts
```

The [faithful roundtrip script](../scripts/verify-faithful-roundtrip.mjs)
reconstructs retained WASM, compiles it, compares the deployed interface and
can run local Soroban host comparisons. It needs Rust with the `wasm32v1-none`
target and the Stellar CLI. Its default corpus is kept in the local research
checkout. For a scoped replay, pass a retained `results.json` with its matching
WASM files and an explicit directory for the new evidence.

```sh
rustup target add wasm32v1-none --toolchain 1.97.1
RUSTUP_TOOLCHAIN=1.97.1 node scripts/verify-faithful-roundtrip.mjs \
  --corpus /path/to/local/corpus/results.json \
  --output /path/to/local/replay
```

The research tools select raw WASM from the current Cargo build report before
copying it to the named fixture or replay artifact. Stellar optimization writes
its own outputs to the specified `--out-dir`.

Faithful replay verifies the recorded inputs, builds and runs conformance
against a private stage, and publishes the verified files before the receipt.
Failed runs print the stage path for diagnostics. Writers sharing a replay or
fixture cache serialize compilation and artifact reads. A fixture receipt
publishes after its files and before the outer replay receipt.
The [V8 verifier](../scripts/verify-lifter-core.mjs) checks both core fixture
buffers against the staged or archived `fixtures/build-results.json` before
instantiation. A direct run can specify the core directory. Its sibling
receipt still identifies the input and rebuild, and a rejected pair leaves
the previous `conformance.json` available.
Native conformance reads the staged `results.json` for the six sample pairs
and `fixtures/build-results.json` for its four generated fixture pairs. The
startup receipt carries the build evidence. The runner verifies it and the
fixture tree before publishing the completed receipt. Direct archived runs
can keep originals in `STELLAR_LIFT_INPUT_DIR` and the faithful build receipt
and rebuilds in `STELLAR_LIFT_ARTIFACT_DIR`. The earlier SDK assessment uses
`real-contract-assessment.json` for its supported partial builds.
An explicit `STELLAR_LIFT_AMM_WASM` rebuild override checks the stock original
against the tracked fixture manifest. Setting both input and rebuild paths
selects an explicit local experiment.
Use a separate output for a standalone fixture build or a `--compile-only`
run when retaining a full host comparison.
The output directory must be physically separate from the retained corpus and
its pinned sources. Symlinks and alternate volume paths use the same check.

The [offline roundtrip runner](../scripts/verify-contract-roundtrip.mjs)
admits a recompilation after Cargo succeeds, the generated source remains
unchanged and the reported artifact validates as WASM. Positive controls and
exact-byte comparisons use the same admission rule. The runner locks its
output, verifies all staged artifacts after the last build, and publishes the
receipt last. A rejected batch retains the previous publication and prints its
stage path. Replay keeps the saved Orion records and rejects a saved input
that would be overwritten by publication.
An incomplete rerun also keeps the previous published receipt when a file
claimed by it has no replacement. That rerun saves its own report in the
diagnostics directory. An initial partial run or a verified byte mismatch
can publish its evidence.

The [top-100 runner](../scripts/check-top-contracts.mjs) verifies each
generated source against the worker's recorded digest before compiling it.
The lane retains that digest for its final source check. A missing or changed
source stays uncompiled while the other lane can produce its own evidence.

The research decompiler workers check the exact WASM buffers they open before
producing a result. The release manifest supplies the engine digest. The
recorded contract hash supplies the input digest. A mismatch stops the worker
before it writes analysis output.

The [SDK regression runner](../scripts/check-sdk-regressions.mjs) checks its
batch in a private directory. It snapshots the generated input for each
native lift and rechecks the input, source, report and compiled output before
publishing the receipt. A failed build or verification leaves the earlier
published batch available.

The [SDK getter case generator](../scripts/build-sdk-getter-cases.mjs)
requires a nonempty list of distinct full program digests before it reads
the generated sources. The reviewed setter comparisons belong to the
single archived program identified by its full digest.

Frozen authorization and error-name comparisons verify the selected
instruction source, SDK source and rebuilt WASM against the saved
producer receipts. The rebuilt module must validate before the
comparison runs. The report keeps its established comparison granularity.
[Frozen rebuild checks](../scripts/frozen-rebuild-comparison.mjs)

The [fixture capture runner](../scripts/check-decompiler-fixtures.mjs) takes
an exclusive publication lock, stages the corpus replacements and writes
the digest manifest last. A caught write failure restores the previous
files. Concurrent verification can reject the temporary publication window.
An interrupted capture can leave a lock and staging directory for recovery.

The lifter fixture builder compiles all five lanes in a private stage, checks
the core comparison and verifies the exact saved inputs before publishing.
It keeps native fixture paths, Cargo locks and the existing target cache.
Caught publication errors restore the earlier output and receipt. An abrupt
stop can leave a lock and staging directory for manual recovery.
[Lifter fixture builder](../scripts/build-lifter-fixtures.mjs)

The full [host conformance suite](../tools/stellar-lifter-conformance/src/lib.rs)
needs harvest, swap-if, yeet, swap, write-prices and amm-swap. A replay can
also compile additional samples. Each label names one portable output
directory and must be unique across case and equivalent Unicode spellings.
For the six named comparisons, the suite uses the checked originals saved
with the rebuilt WASM in the replay evidence directory. An existing evidence
directory can be reused with ordinary directories and WASM files. The full
suite also uses the established SDK research fixtures in the local checkout,
including when run directly.
For native authorization, named-error, getter, metadata, map, struct, default
Numeric and Randomized, and historical comparisons, keep `top100/results.json` or
`regressions/results.json` beside the matching WASM archive. The
[native SDK input reader](../tools/stellar-lifter-conformance/src/sdk_artifacts.rs)
checks each selected original and rebuild against the producer receipt. The
host scenarios run those exact checked bytes and input failures preserve the
previous report.
Grouped historical replays check every selected named and top-100 WASM pair
before starting comparisons. This includes the final decode case where enabled.
Numeric and Randomized rebuild overrides keep the known original pinned.
An explicit Randomized program folder supplies its own experiment pair. The
known original-only storage probe needs only the hash-pinned original.
Official SDK examples use the checked-in fixture provenance and the selected
`sdk/results.json` receipt, including when `STELLAR_SDK_EXAMPLE_DIR` selects a
different archive. Earlier receipts may omit the optional `inputSdk` field.
Each sample verifies both modules before its first scenario and report write.
Use `--compile-only` to check compilation for a different nonempty corpus.
Rebuild with the generated build profiles and any required memory-export
linker hint. Record the actual engine, input and output hashes, toolchain
versions and per-method coverage for any result you cite. Contract execution
during replay runs in the local host.

The local research checkout retains `docs/VERIFICATION.md`,
`docs/DECOMPILER-ROUNDTRIP-FIX.md`, `docs/SDK-MAPS-AND-STATEFUL-TESTING.md` and
associated comparison reports. These and the original research corpus remain
local. Each report documents the tested snapshot and the limits of its evidence.
