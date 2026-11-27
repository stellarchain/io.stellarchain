use std::{fs, process::Command};

#[test]
fn all_six_real_contracts_generate_compilable_rust() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../tests/fixtures/decompiler/2026-11-07");
    let tmp = std::env::temp_dir().join(format!("stellar-lift-{}", std::process::id()));
    fs::create_dir_all(&tmp).unwrap();
    for sample in [
        "harvest",
        "swap-if",
        "yeet",
        "swap",
        "write-prices",
        "amm-swap",
    ] {
        let bytes = fs::read(root.join(sample).join("original.wasm")).unwrap();
        let code = stellar_wasm_lifter::lift(&bytes)
            .unwrap_or_else(|e| panic!("{sample} cannot be translated: {e}"));
        assert!(
            !code.contains("TODO"),
            "{sample} contains unresolved behavior"
        );
        assert!(!code.contains("unimplemented!"));
        let source = tmp.join(format!("{sample}.rs"));
        fs::write(&source, &code).unwrap();
        let output = Command::new("rustc")
            .args(["--edition=2021", "--crate-type=rlib", "--crate-name=lifted"])
            .arg(&source)
            .arg("-o")
            .arg(tmp.join(format!("{sample}.rlib")))
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{sample}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
    fs::remove_dir_all(tmp).unwrap();
}

#[test]
fn invalid_or_non_stellar_features_are_rejected_before_emission() {
    assert!(stellar_wasm_lifter::lift(b"not wasm").is_err());
    let floats =
        wat::parse_str("(module (memory 1) (func (export \"float\") (result f32) f32.const 1))")
            .unwrap();
    assert!(stellar_wasm_lifter::lift(&floats).is_err());
    let unknown =
        wat::parse_str("(module (import \"made_up\" \"host\" (func (result i64))) (memory 1))")
            .unwrap();
    assert!(stellar_wasm_lifter::lift(&unknown).is_err());
}

#[test]
fn source_preserves_raw_exports_and_the_soroban_interface() {
    let bytes = include_bytes!("../../../tests/fixtures/contract-harvest.wasm");
    let code = stellar_wasm_lifter::lift(bytes).unwrap();
    assert!(code.contains("export_name = \"harvest\""));
    assert!(code.contains("export_name = \"__constructor\""));
    assert!(code.contains("link_section = \"contractspecv0\""));
    assert!(code.contains("link_section = \"contractenvmetav0\""));
    assert!(!code.contains("link_section = \"contractmetav0\""));
}

#[test]
fn recovered_names_and_pretty_printing_make_the_real_entry_point_readable() {
    let code = stellar_wasm_lifter::lift(include_bytes!(
        "../../../tests/fixtures/contract-harvest.wasm"
    ))
    .unwrap();
    assert!(
        code.contains("pub fn harvest("),
        "Use the actual exported function name"
    );
    assert!(
        code.contains("fn host_get_ledger_sequence("),
        "Use the official host function name"
    );
    assert!(
        code.contains("farmer_val: i64"),
        "Recover argument names from the embedded specification"
    );
    assert!(code.contains("pails_val: i64"));
    assert!(
        code.contains("/// Rust function: harvest"),
        "Keep source navigation connected after renaming"
    );
    assert!(!code.contains("self.func18("));
    assert!(!code.contains("self.imports.import0("));
    assert!(
        !code
            .lines()
            .any(|line| line.contains("let v4: i64") && line.len() > 140),
        "Wrap generated expressions"
    );
}

#[test]
fn real_names_cannot_shadow_constructor_or_memory_helpers() {
    let bytes = wat::parse_str("(module (memory (export \"memory\") 1) (func (export \"new\") (result i32) i32.const 7) (func (export \"r32\") (param i32) (result i32) local.get 0 i32.load))").unwrap();
    let code = stellar_wasm_lifter::lift(&bytes).unwrap();
    assert!(code.contains("pub fn contract_new("));
    assert!(code.contains("pub fn contract_r32("));
    assert!(code.contains("export_name = \"new\""));
    assert!(code.contains("export_name = \"r32\""));
}

#[test]
fn retained_private_wasm_names_are_recovered_when_available() {
    let bytes = wat::parse_str("(module (func $calculate (param i64) (result i64) local.get 0 i64.const 1 i64.add) (func (export \"entry\") (param i64) (result i64) local.get 0 call $calculate))").unwrap();
    let code = stellar_wasm_lifter::lift(&bytes).unwrap();
    assert!(code.contains("pub fn calculate("));
    assert!(code.contains("pub fn entry("));
}
