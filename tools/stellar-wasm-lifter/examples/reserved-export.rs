//! A valid function can have the same name as Rust's default memory export.
use std::{borrow::Cow, fs, path::PathBuf};
use wasm_encoder::Section;
fn main() -> Result<(), String> {
    let output = PathBuf::from(std::env::args().nth(1).ok_or("Expected output folder")?);
    fs::create_dir_all(output.join("src")).map_err(|e| e.to_string())?;
    let mut input =
        wat::parse_str("(module (func (export \"memory\") (result i64) i64.const 180388626436))")
            .map_err(|e| e.to_string())?;
    wasm_encoder::CustomSection {
        name: Cow::Borrowed("contractenvmetav0"),
        data: Cow::Borrowed(&[0, 0, 0, 0, 0, 0, 0, 29, 0, 0, 0, 0]),
    }
    .append_to(&mut input);
    fs::write(output.join("original.wasm"), &input).map_err(|e| e.to_string())?;
    fs::write(
        output.join("src/lib.rs"),
        stellar_wasm_lifter::lift(&input)?,
    )
    .map_err(|e| e.to_string())?;
    fs::write(
        output.join("Cargo.toml"),
        r#"[package]
name = "reserved_export_fixture"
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
