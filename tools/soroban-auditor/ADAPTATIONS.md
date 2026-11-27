# Browser adapter and reconstruction engine

Upstream: https://github.com/stellarchain/soroban-auditor
Commit: `5c2aff47e83d4fbba3242a7a368c0bfd779b30a8` (v2.5.1).
The upstream MIT license is retained in LICENSE and shipped with the browser artifact.

Local changes:

- `sc.20` removes immediate, single-use primitive return aliases only for
  independently typed literals/locals and exact SDK storage operations. Imports,
  all binding patterns and scoped items bound the proof. Defaults, failure
  behavior, statement order and discarded values stay explicit. See
  `../../docs/SDK-DIRECT-RETURNS.md` for research and verification limits.

- `sc.19.1` distinguishes typed stored addresses from competing incoming
  address parameters, retaining the existing reversible-rename proof. A late
  comparison pass uses fresh binding facts to simplify complete single-use
  Address order encodings. Operands, clones, guards and authorization order are
  preserved; unsupported/custom-type shapes remain explicit. Eighteen methods
  improve, with 137 new paired host checks and two rejected local mutants.
  See `../../docs/SDK-AUTHORIZATION-READABILITY.md` for sources and limits.

- `sc.18.1` labels proved constant contract failures with unique retained error
  variants, catalogued before ambiguous types are quarantined. Missing/colliding
  names stay numeric. Error enums use `#[repr(u32)]`, including the maximum valid
  contract code on wasm32; public method signatures and recovery stay unchanged.
  See `../../docs/SDK-NAMED-ERRORS.md` for research and exact verification limits.

- `sc.17` retains nonempty valid function documentation as explicitly unverified
  author comments after layout. Executable/attribute tokens must remain unchanged;
  controls are escaped and private/unsupported bodies do not acquire annotations.
  Browser symbol/diagnostic analysis ignores author rows, method links include
  their context, and the reader uses semantic text contrast. Forty-nine methods
  gain context; all 51 rebuilt SDK binaries remain identical. See
  `../../docs/SDK-INTERFACE-DOCUMENTATION.md`.

- `sc.16` reconstructs the exact dense token-metadata pattern as an explicitly
  inferred private record. It retains the original field order, types, strict
  dense unpack, presence errors and TTL effects; it does not use the modern
  sparse `contracttype` derive or add spec/ABI entries. Three changed programs
  have 315 paired metadata cases and a sparse-decoder mutation check. Runtime
  coverage excludes private helpers while rejecting missing/extra public methods.
  See `../../docs/SDK-NAMED-RECORDS.md`.

- `sc.15` extends typed object recovery to exact repeated checked extractions
  and direct getter returns. Raw escapes, mismatched/numeric types, attributed
  locals, shadowing, macro uses and custom failure effects keep their explicit
  representation. Twenty changed SDK binaries have 567 paired selected-method
  local-host checks, plus a wrong-key mutation check. Recovery is unchanged;
  these checks do not establish whole-program equivalence. See
  `../../docs/SDK-TYPED-GETTERS.md`.

- `sc.14.3` names generated storage locals from observed key literals/variants and
  actual storage use, verifies reverse-renaming equivalence, simplifies proved
  boolean/integer negations, and inlines adjacent single-use literal Symbols into
  their unchanged vector construction. Public names, key encoding, errors and
  execution order are retained. Unknown operators, floats, shadowing, macros,
  mutability and intervening effects retain their explicit form. Research and
  constraints: `../../docs/CONTRACT-READABILITY-RESEARCH.md`.

- `sc.13` uses source-positioned SDK layout: compact short signatures and method
  chains, block-indented long calls and consistent declaration spacing. Reparsed
  tokens must match except for optional call/signature trailing commas. Literals,
  comments, tuple arity and macro text are protected; position-sensitive macros
  retain original layout. See `../../docs/SDK-READABLE-LAYOUT.md`.

- `sc.12` renders exactly matched token/SAC ABIs through official SDK clients,
  reuses scoped clients, and names observed authorization and paired balance
  roles. Unknown return types and mismatched signatures retain generic calls.
  Single-use custom symbols are visible at the call site. Coverage is unchanged;
  the three changed SDK binaries have fresh local-host comparisons. See
  `../../docs/SDK-TYPED-CLIENTS.md` for the SDK28 address conversion and limits.

- `sc.11` adds SDK tuple arguments with borrowed objects, removal of immediate
  single-use argument vectors, checked arithmetic returns, common Copy return
  tails and names derived from repeated call symbols. Function spacing is
  token-checked. Same 195-method coverage; all instruction rebuilds unchanged.
  See `../../docs/SDK-IDIOMATIC-CALLS.md` for proof restrictions and host checks.

- `sc.10.1` simplifies guarded object storage reads, checked Void returns,
  Copy-valued arguments, atomic parentheses and numeric limits. Rewrites reject
  raw escapes, shadowing, numeric wire normalization and effectful failure paths.
  Coverage remains 195 methods / 77 addresses / two complete contracts. See
  `../../docs/SDK-READABILITY.md` for unchanged rebuilds and exact host checks.

- `sc.9.1` adds proved signed 128-bit encoders, exact limb arithmetic, repeated
  predicate tracking and conservative numeric/control-flow presentation. Same
  frozen sample: 195 recovered methods, 77 compiled SDK addresses, two complete
  contracts, no methods lost, all instruction rebuilds unchanged. The new complete
  contract passes 60 local-host scenarios; signed/branch fixtures add 38 comparisons.
  See `../../docs/SDK-NUMERIC-RECOVERY.md` for exact source and test limitations.

- `sc.8` adds exact dense map operations, immutable map updates and bounded
  struct result recovery. The same frozen sample has 182 SDK methods, up from
  164; address coverage remains 77/100 with one complete contract. Seeded stateful
  execution adds 512 comparisons with per-contract storage attribution and a
  wrong-error mutation check. See `../../docs/SDK-MAPS-AND-STATEFUL-TESTING.md`.

- `sc.7` proves I128/U128 decoder helpers, U128 normalization and matching limb
  comparisons before emitting typed values and nested SDK calls. The real
  conditional-swap contract is complete, compiles unchanged and passes 17 local
  host scenarios. The same frozen corpus has 164 methods / 77 compiled SDK
  addresses, one complete. All instruction rebuilds and source hashes remain
  unchanged. Published engine URLs are retained for already-open app versions.
  See `../../docs/SDK-COMPLETE-CONTRACT.md` for source and exact execution evidence.
- `sc.6` preserves wasm32 dispatcher widths, parallel assignments, encoded U32
  masks/comparisons, narrow stores and physical signedness. It adds proved object
  comparisons, storage deletion and dynamic TTL extension, plus per-key presence
  proofs to avoid changing missing-storage error codes. Same frozen corpus:
  162 methods, 76 addresses, 50 unique compiled partial SDK programs. Full SDK
  recovery is still zero; all 67 instruction sources remain unchanged. See
  `../../docs/SDK-RECOVERY-PASS2.md` for exact host checks and evidence.

- `sc.5` improves only strict SDK recovery: compiler switches, partial memory and
  narrow loads, proved stored-value conversions, basic host reads, exact contract
  failures and isolation of ambiguous types. On the same 100-address corpus,
  SDK methods increase 33→127 and partial coverage 34→64. All 67 instruction
  source hashes are unchanged. Full SDK recovery remains zero. See
  `../../docs/SDK-RECOVERY-IMPROVEMENTS.md` for unchanged builds and local-host evidence.
- Shared `app::decompile_bytes` entry point; CLI and stdin preserve embedded specs.
- Direct `stellar-xdr` / `soroban-env-common` dependencies replace the guest SDK
  dependency, avoiding its panic handler in a std-based browser tool.
- `ethnum` 1.5.3 fixes the locked 1.5.0 incompatibility with Rust 1.97.1.
- `browser.rs` exposes an owned-buffer ABI; `progress.rs` sends real phase/function
  progress to the worker. Only the decompiler is instantiated, never the input.
- Spec errors become an explicit unsupported result. Unspecified account types
  are flagged rather than filled in with the upstream account-specific template.
- Input is limited to 3MiB and 2,048 WASM functions; maximum linear memory is
  256MiB. The worker is terminated after 45 seconds or on user cancellation.
- Release artifact and source digests are checked by the frontend build.
- `app::decompile_bytes` now uses `../stellar-wasm-lifter`, which translates
  validated instructions through pinned, vendored `wasm2rs 0.2.0` and generates
  raw Stellar ABI glue. It supports the current protocol 29 host ABI, including
  sparse maps. The original heuristic pipeline remains explicitly named
  `decompile_bytes_heuristic` for comparison; it is never a production fallback.
- The adapter preserves function exports, contract specification and environment
  metadata, virtualizes the original linear memory, and relocates only documented
  host-memory parameters. Missing or hidden original memory remains inaccessible
  to host functions. Source-build attestations are not copied.
- `../wasm2rs/ADAPTATIONS.md` records the generic declared-memory-maximum fix.
  `../../docs/DECOMPILER-FIX-PLAN.md` records the acceptance gates and evidence.
- The readable pass uses pinned syn/prettyplease to format the actual Rust AST.
  Export, interface-parameter, official host-API and retained private names are
  recovered with collision-safe identifiers. No inferred SDK bodies are added.
- `sc.4` adds strict SDK recovery as a separate view, sharing the same semantic
  lowering. Unsupported methods have explicit coverage records and no SDK body.
  The owned-buffer browser ABI returns both views; the full instruction view
  remains unchanged. SDK source/build/host evidence and research are documented
  in `../../docs/SDK-DECOMPILATION-REPORT.md`.

The original checkout reproduced five archived heuristic library-unit failures:
`wraps_match_break_when_outside_loop`, `rewrite_counted_loop_to_for`,
`test_detects_conversions`, `test_extract_var_declaration` and
`test_renames_variables`. The `sc.21` audit follow-up repairs that baseline:

- Break-only matches retain their scrutinee and loop exits, including labels.
- Counted-loop recovery requires a typed zero initializer, an unchanged bound,
  a terminal unit increment, no skipped increment and no later counter use.
  Cast-dependent or otherwise unproven forms retain their original loop.
- Declaration parsing stops at the first type or initializer delimiter. Renaming
  avoids parameter collisions and leaves literal/comment-bearing functions alone.
- Raw conversion elimination accepts only the exact identifier roundtrip.
  The obsolete test expecting invented TODOs now asserts that typed conversion
  chains stay intact, alongside positive and negative roundtrip cases.
- Storage recognition has a runnable documentation example rather than isolated
  fragments referring to undeclared values or an invented storage helper.

At sc.21, all 80 library tests, 80 binary-unit tests, 88 explicit integration tests and the
documentation example pass locally on Rust 1.97.1. CI now runs this locked suite.
These changes concern the retained heuristic implementation; it remains outside
the standard browser path. Rebuilding preserves the exact browser WASM hash while
updating the manifest's version and source digest. Reconstruction remains labelled
experimental: generated Rust is not the original source, and compilation alone
does not prove behavioral equivalence. See the round-trip evidence for tested
contracts, differential scenarios and resource limitations.

The `sc.22` follow-up tightens the archived source rewrites at parsed Rust syntax
boundaries. Local renaming edits one unshadowed top-level binding and its expression
paths; it preserves field members, explicit field labels and qualified paths.
Macros, shorthand fields, nested items, ambiguous patterns and name collisions
cause the rename to be declined. Exact raw-value roundtrips are recognized as
unqualified call expressions, preserving comments, literal contents and macro
tokens. Source edits use byte spans, including when preceding text contains
Unicode. This is conservative syntax handling, not Rust name resolution or a
new claim of semantic equivalence.

Rust 1.97.1 passes 83 library, 83 binary-unit, 88 integration and one documentation
test. The default Node and lifter suites now use digest-pinned inputs in
`../../tests/fixtures/decompiler/`; ignored research output is not required.
Rebuilding sc.22 produces binary SHA-256
`a8e844f4b2f4a32c7cfa2c9b35f5d26187113327fb055b2632c3d43984495684`.
The binary changes with the parser dependency features; the standard browser
path still does not call these archived transforms. All frozen exact-source
checks pass unchanged. Historical host results remain historical; no new
differential host replay is asserted here.
