# StellarChain semantic corrections

Vendored from the published MIT-licensed wasm2rs 0.2.0 crate, upstream commit
`5d3e4d47e75add758bfeb38a7967b7d78aec8f55`. Original license is retained.
No network provider, interpreter or LLM is added.

The independent original-versus-rebuilt V8 tests reproduced a `memory.grow`
error: a memory declared with maximum three pages could grow to four. The
upstream generator recorded maximum sizes but enforced them only for shared
memory. The patched helper receives the actual memory's maximum for all memories,
checks arithmetic/address-space limits and returns -1 on failed allocation.
Bounds checks remain enabled. The imported-memory regression failed before the
correction; run:

```sh
cargo test --manifest-path tools/wasm2rs/Cargo.toml --no-default-features --test it imported_memory_growth_retains_the_declared_maximum
node scripts/build-lifter-fixtures.mjs
```

The generator remains a standard WASM-to-Rust lowering. No contract-specific
source fixups or removed operations are involved. The browser artifact's source
digest covers this vendored generator as well as the Stellar adapter.
