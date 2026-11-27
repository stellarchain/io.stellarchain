//! Standard integer WASM feature cases, checked against V8's original execution.
use std::{fs, path::PathBuf};

fn main() -> Result<(), String> {
    let output = PathBuf::from(std::env::args().nth(1).ok_or("Expected output folder")?);
    fs::create_dir_all(output.join("src")).map_err(|e| e.to_string())?;
    let mut functions = String::new();
    for width in [32, 64] {
        for operation in [
            "add", "sub", "mul", "div_s", "div_u", "rem_s", "rem_u", "and", "or", "xor", "shl",
            "shr_s", "shr_u", "rotl", "rotr", "eq", "ne", "lt_s", "lt_u", "gt_s", "gt_u", "le_s",
            "le_u", "ge_s", "ge_u",
        ] {
            let result_width = if [
                "eq", "ne", "lt_s", "lt_u", "gt_s", "gt_u", "le_s", "le_u", "ge_s", "ge_u",
            ]
            .contains(&operation)
            {
                32
            } else {
                width
            };
            functions.push_str(&format!("(func (export \"i{width}_{operation}\") (param i{width} i{width}) (result i{result_width}) local.get 0 local.get 1 i{width}.{operation})\n"));
        }
        for operation in ["clz", "ctz", "popcnt", "eqz", "extend8_s", "extend16_s"] {
            let result_width = if operation == "eqz" { 32 } else { width };
            functions.push_str(&format!("(func (export \"i{width}_{operation}\") (param i{width}) (result i{result_width}) local.get 0 i{width}.{operation})\n"));
        }
    }
    let wat = format!(
        r#"(module
        (memory (export "memory") 1 3)
        (global $g (mut i64) (i64.const 7))
        (type $unary (func (param i32) (result i32)))
        (table 3 funcref)
        (func $twice (type $unary) local.get 0 i32.const 2 i32.mul)
        (func $plus (type $unary) local.get 0 i32.const 17 i32.add)
        (func $wrong (result i64) i64.const 99)
        (elem (i32.const 0) $twice $plus $wrong)
        (data $passive "abcdefgh")
        {functions}
        (func (export "extend32_s") (param i64) (result i64) local.get 0 i64.extend32_s)
        (func (export "wrap64") (param i64) (result i32) local.get 0 i32.wrap_i64)
        (func (export "extend32_u") (param i32) (result i64) local.get 0 i64.extend_i32_u)
        (func (export "global") (param i64) (result i64)
            global.get $g local.get 0 i64.add global.set $g global.get $g)
        (func (export "branch") (param i32) (result i32)
            block (result i32)
                i32.const 91 local.get 0 br_if 0 drop i32.const 37
            end)
        (func (export "loop_sum") (param i32) (result i32) (local $sum i32)
            block $done loop $again
                local.get 0 i32.eqz br_if $done
                local.get $sum local.get 0 i32.add local.set $sum
                local.get 0 i32.const 1 i32.sub local.set 0 br $again
            end end local.get $sum)
        (func (export "branch_table") (param i32) (result i32)
            block $exit (result i32)
              block $one block $zero
                local.get 0 br_table $zero $one $one
              end i32.const 5 br $exit
              end i32.const 9
            end)
        (func (export "indirect") (param i32 i32) (result i32)
            local.get 0 local.get 1 call_indirect (type $unary))
        (func (export "storeload") (param i32 i64) (result i64)
            local.get 0 local.get 1 i64.store offset=3 align=1
            local.get 0 i64.load offset=3 align=1)
        (func (export "signed_byte") (param i32) (result i32)
            i32.const 512 local.get 0 i32.store8
            i32.const 512 i32.load8_s)
        (func (export "memory_size") (result i32) memory.size)
        (func (export "grow") (param i32) (result i32) local.get 0 memory.grow)
        (func (export "bulk") (param i32) (result i64)
            i32.const 100 i32.const 0 i32.const 8 memory.init $passive
            i32.const 101 i32.const 100 i32.const 7 memory.copy
            i32.const 104 local.get 0 i32.const 2 memory.fill
            i32.const 100 i64.load align=1)
        (func (export "drop_data") (result i32)
            data.drop $passive i32.const 0)
    )"#
    );
    let bytes = wat::parse_str(wat).map_err(|e| e.to_string())?;
    fs::write(output.join("original.wasm"), &bytes).map_err(|e| e.to_string())?;
    fs::write(
        output.join("src/lib.rs"),
        stellar_wasm_lifter::lift(&bytes)?,
    )
    .map_err(|e| e.to_string())?;
    fs::write(
        output.join("Cargo.toml"),
        r#"[package]
name = "core_ops_fixture"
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
"#,
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
