//! Controlled counterexamples for host-memory and integer/control-flow semantics.
use std::{borrow::Cow, fs, path::PathBuf};
use wasm_encoder::Section;

fn val(value: u32) -> i64 {
    ((u64::from(value) << 32) | 4) as i64
}

fn main() -> Result<(), String> {
    let output = std::env::args().nth(1).ok_or("Expected output folder")?;
    let output = PathBuf::from(output);
    let no_memory = std::env::args().nth(2).as_deref() == Some("--no-memory");
    let hidden_memory = std::env::args().nth(2).as_deref() == Some("--hidden-memory");
    fs::create_dir_all(&output).map_err(|e| e.to_string())?;
    let original = include_bytes!("../../../tests/fixtures/contract-harvest.wasm");
    let mut environment = wasmparser::Parser::new(0)
        .parse_all(original)
        .find_map(|p| {
            if let Ok(wasmparser::Payload::CustomSection(s)) = p {
                if s.name() == "contractenvmetav0" {
                    return Some(s.data().to_vec());
                }
            }
            None
        })
        .ok_or("Missing environment metadata")?;
    environment[4..8].copy_from_slice(&29u32.to_be_bytes());
    let mut functions = String::new();
    for (name, position, count) in [
        ("valid", val(65532), val(4)),
        ("bad_pos_tag", 0, val(0)),
        ("bad_len_tag", val(0), 0),
        ("oob", val(65536), val(1)),
        ("zero_oob", val(65537), val(0)),
        ("overflow", val(u32::MAX), val(8)),
    ] {
        functions.push_str(&format!("(func (export \"{name}\") (result i64) i64.const {position} i64.const {count} call $bytes)\n"));
    }
    // A map key is a nested pointer/length descriptor. Every descriptor must be
    // relocated; bounds/type failures must retain the original host error.
    functions.push_str(&format!("(func (export \"nested_oob\") (result i64) i64.const {} i64.const {} i64.const {} call $map)\n", val(32), val(48), val(1)));
    functions.push_str(&format!("(func (export \"bad_map_first\") (result i64) i64.const 0 i64.const {} i64.const {} i64.const {} call $unpack)\n", val(65536), val(48), val(1)));
    let wat = if no_memory || hidden_memory {
        format!("(module (import \"b\" \"3\" (func $bytes (param i64 i64) (result i64))) {} (func (export \"empty\") (result i64) i64.const 4 i64.const 4 call $bytes))", if hidden_memory { "(memory 1)" } else { "" })
    } else {
        format!(
            r#"(module
        (import "b" "3" (func $bytes (param i64 i64) (result i64)))
        (import "m" "9" (func $map (param i64 i64 i64) (result i64)))
        (import "m" "a" (func $unpack (param i64 i64 i64 i64) (result i64)))
        (import "m" "b" (func $sparse (param i64 i64 i64) (result i64)))
        (import "m" "c" (func $sparse_unpack (param i64 i64 i64 i64) (result i64)))
        (import "v" "g" (func $vec (param i64 i64) (result i64)))
        (memory (export "memory") 1 2)
        (data (i32.const 32) "\00\00\01\00\04\00\00\00")
        (data (i32.const 48) "\04\00\00\00\01\00\00\00")
        (data (i32.const 64) "\c8\00\00\00\01\00\00\00\c9\00\00\00\01\00\00\00")
        (data (i32.const 96) "\02\00\00\00\00\00\00\00\04\00\00\00\07\00\00\00")
        (data (i32.const 200) "ab")
        (data (i32.const 65532) "test")
        {functions}
        (func $sparse_read (export "sparse") (result i64)
            i64.const 274877906948 i64.const 412316860420 i64.const 8589934596 call $sparse)
        (func (export "sparse_unpack") (result i64)
            call $sparse_read i64.const 274877906948 i64.const 481036337156 i64.const 8589934596 call $sparse_unpack drop
            i64.const 481036337156 i64.const 8589934596 call $vec)
    )"#
        )
    };
    let mut input = wat::parse_str(&wat).map_err(|e| e.to_string())?;
    wasm_encoder::CustomSection {
        name: Cow::Borrowed("contractenvmetav0"),
        data: Cow::Borrowed(&environment),
    }
    .append_to(&mut input);
    let source = stellar_wasm_lifter::lift(&input)?;
    fs::write(output.join("original.wasm"), input).map_err(|e| e.to_string())?;
    fs::create_dir_all(output.join("src")).map_err(|e| e.to_string())?;
    fs::write(output.join("src/lib.rs"), source).map_err(|e| e.to_string())?;
    let manifest = r#"[package]
name = "host_memory_fixture"
version = "0.1.0"
edition = "2021"
[workspace]
[lib]
crate-type = ["cdylib"]
[dependencies]
dlmalloc = { version = "=0.2.13", features = ["global"] }
[profile.release]
opt-level = "z"
overflow-checks = true
panic = "abort"
lto = true
codegen-units = 1
strip = "symbols"
"#;
    let name = if no_memory {
        "no_memory_fixture"
    } else if hidden_memory {
        "hidden_memory_fixture"
    } else {
        "host_memory_fixture"
    };
    fs::write(
        output.join("Cargo.toml"),
        manifest.replace("host_memory_fixture", name),
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
