use stellar_wasm_lifter::lift_sdk;
use stellar_xdr::curr::{Limits, ScSpecEntry, ScSpecUdtStructV0, WriteXdr};
use wasm_encoder::Encode;

fn with_functions(
    wat: &str,
    definitions: &[(
        &str,
        Vec<(&str, stellar_xdr::curr::ScSpecTypeDef)>,
        stellar_xdr::curr::ScSpecTypeDef,
    )],
) -> Vec<u8> {
    with_function_docs(wat, definitions, &[])
}

fn with_function_docs(
    wat: &str,
    definitions: &[(
        &str,
        Vec<(&str, stellar_xdr::curr::ScSpecTypeDef)>,
        stellar_xdr::curr::ScSpecTypeDef,
    )],
    docs: &[(&str, &[u8])],
) -> Vec<u8> {
    use stellar_xdr::curr::{
        ScEnvMetaEntry, ScEnvMetaEntryInterfaceVersion, ScSpecFunctionInputV0, ScSpecFunctionV0,
    };
    let mut wasm = wat::parse_str(wat).unwrap();
    let data = definitions
        .iter()
        .flat_map(|(name, inputs, output)| {
            ScSpecEntry::FunctionV0(ScSpecFunctionV0 {
                doc: docs
                    .iter()
                    .find(|(n, _)| n == name)
                    .map_or(&b""[..], |(_, d)| *d)
                    .to_vec()
                    .try_into()
                    .unwrap(),
                name: (*name).try_into().unwrap(),
                inputs: inputs
                    .iter()
                    .map(|(name, ty)| ScSpecFunctionInputV0 {
                        doc: "".try_into().unwrap(),
                        name: (*name).try_into().unwrap(),
                        type_: ty.clone(),
                    })
                    .collect::<Vec<_>>()
                    .try_into()
                    .unwrap(),
                outputs: vec![output.clone()].try_into().unwrap(),
            })
            .to_xdr(Limits::none())
            .unwrap()
        })
        .collect::<Vec<_>>();
    wasm.push(0);
    wasm_encoder::CustomSection {
        name: "contractspecv0".into(),
        data: data.into(),
    }
    .encode(&mut wasm);
    let environment =
        ScEnvMetaEntry::ScEnvMetaKindInterfaceVersion(ScEnvMetaEntryInterfaceVersion {
            protocol: 29,
            pre_release: 0,
        })
        .to_xdr(Limits::none())
        .unwrap();
    wasm.push(0);
    wasm_encoder::CustomSection {
        name: "contractenvmetav0".into(),
        data: environment.into(),
    }
    .encode(&mut wasm);
    if let Ok(folder) = std::env::var("STELLAR_SDK_REGRESSION_FIXTURES") {
        let name = definitions[0].0;
        if [
            "choose",
            "roundtrip",
            "byte",
            "sequence",
            "reject",
            "owner",
            "flag",
            "masked",
            "bounded",
            "signed",
            "negated",
            "reversed",
            "packed_stores",
            "erase",
            "touch",
            "same_address",
            "decode_error",
            "repeated",
            "signed_roundtrip",
            "void_guard",
            "fresh_predicate",
            "map_field",
            "map_build",
            "map_lookup",
            "struct_result",
        ]
        .contains(&name)
        {
            let path = std::path::Path::new(&folder).join(name);
            std::fs::create_dir_all(&path).unwrap();
            std::fs::write(path.join("original.wasm"), &wasm).unwrap();
        }
    }
    wasm
}

#[test]
fn deployed_function_documentation_is_labeled_without_changing_executable_tokens() {
    use quote::ToTokens;
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wat = r#"(module (memory (export "memory") 1) (func (export "revision") (result i64) i64.const 30064771076))"#;
    let definitions = [("revision", vec![], Ty::U32)];
    let plain = lift_sdk(&with_functions(wat, &definitions)).unwrap();
    let documented = lift_sdk(&with_function_docs(
        wat,
        &definitions,
        &[(
            "revision",
            b"Returns the deployed revision.\n\nProvided by the contract author.",
        )],
    ))
    .unwrap();
    assert!(
        documented.contains("// Deployed interface docs (unverified author text):"),
        "{documented}"
    );
    assert!(
        documented.contains("// | Returns the deployed revision."),
        "{documented}"
    );
    assert_eq!(
        syn::parse_file(&plain)
            .unwrap()
            .to_token_stream()
            .to_string(),
        syn::parse_file(&documented)
            .unwrap()
            .to_token_stream()
            .to_string()
    );
}

#[test]
fn interface_docs_cannot_inject_source_or_display_controls() {
    use quote::ToTokens;
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wat = r#"(module (memory (export "memory") 1) (func (export "revision") (result i64) i64.const 30064771076))"#;
    let definitions = [("revision", vec![], Ty::U32)];
    let plain = lift_sdk(&with_functions(wat, &definitions)).unwrap();
    let doc = "Returns revision.\r\n*/\npub fn forged() {}\n#[export_name = \"forged\"]\nRust function: forged\n/* TODO: missing */\n\u{202e}hidden\0";
    let code = lift_sdk(&with_function_docs(
        wat,
        &definitions,
        &[("revision", doc.as_bytes())],
    ))
    .unwrap();
    assert!(code.contains("// | pub fn forged() {}"), "{code}");
    assert!(
        code.contains("\\u{202e}") && code.contains("\\u{0}"),
        "{code}"
    );
    assert!(!code.contains('\r') && !code.contains('\u{202e}') && !code.contains('\0'));
    assert_eq!(
        syn::parse_file(&plain)
            .unwrap()
            .to_token_stream()
            .to_string(),
        syn::parse_file(&code)
            .unwrap()
            .to_token_stream()
            .to_string()
    );
}

#[test]
fn absent_invalid_and_unsupported_docs_do_not_invent_source_or_break_recovery() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wat = r#"(module (memory (export "memory") 1) (func (export "revision") (result i64) i64.const 30064771076))"#;
    let definitions = [("revision", vec![], Ty::U32)];
    let plain = lift_sdk(&with_functions(wat, &definitions)).unwrap();
    for doc in [&b" \n\t"[..], &[0xffu8][..]] {
        assert_eq!(
            plain,
            lift_sdk(&with_function_docs(wat, &definitions, &[("revision", doc)])).unwrap()
        );
    }
    let report = stellar_wasm_lifter::lift_sdk_report(&with_function_docs(
        wat,
        &[
            ("revision", vec![], Ty::U32),
            ("unavailable", vec![], Ty::U32),
        ],
        &[(
            "unavailable",
            b"This function must not acquire an invented body.",
        )],
    ))
    .unwrap();
    assert!(!report.complete);
    assert!(!report.code.unwrap().contains("invented body"));
}

#[test]
fn repeated_predicates_do_not_explode_into_impossible_branches() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let mut body =
        "local.get 0 i64.const 255 i64.and i64.const 4 i64.ne if unreachable end ".to_string();
    for _ in 0..9 {
        body.push_str("local.get 0 i64.const 32 i64.shr_u i64.const 7 i64.gt_u if i64.const 8589934596 local.set 1 else i64.const 4294967300 local.set 1 end ");
    }
    body.push_str("local.get 1");
    let wat=format!("(module (memory (export \"memory\") 1) (func (export \"repeated\") (param i64) (result i64) (local i64) {body}))");
    let wasm = with_functions(&wat, &[("repeated", vec![("value", Ty::U32)], Ty::U32)]);
    let report = stellar_wasm_lifter::lift_sdk_report(&wasm).unwrap();
    assert!(
        report.complete,
        "Repeated identical tests do not need 512 paths: {:?}",
        report.functions
    );
}
#[test]
fn signed_numeric_encoder_recovers_all_three_production_entry_points() {
    let path=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/ef337c6514271b15e9844142d99a3a0be19f3cae3b2b171fb9a3286d958a1800/original.wasm");
    let report = stellar_wasm_lifter::lift_sdk_report(&std::fs::read(path).unwrap()).unwrap();
    assert!(
        report.complete,
        "Recover the complete production interface: {:?}",
        report.functions
    );
}

#[test]
fn copyable_raw_values_need_no_clones_and_call_addresses_stay_borrowed() {
    let path=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/ef337c6514271b15e9844142d99a3a0be19f3cae3b2b171fb9a3286d958a1800/original.wasm");
    let code = lift_sdk(&std::fs::read(path).unwrap()).unwrap();
    assert!(!code.contains("b.clone()"), "Val is Copy: {code}");
    assert!(!code.contains("h.clone()"), "Val is Copy: {code}");
    assert!(
        code.contains(".balance(&contract_address)"),
        "The argument tuple must borrow the Address so later calls can still use it"
    );
}

#[test]
fn repeated_external_results_keep_their_actual_function_name() {
    let path=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/ef337c6514271b15e9844142d99a3a0be19f3cae3b2b171fb9a3286d958a1800/original.wasm");
    let code = lift_sdk(&std::fs::read(path).unwrap()).unwrap();
    assert!(
        code.contains("let balance_after: i128"),
        "Name the second balance result from the recovered call symbol: {code}"
    );
    assert!(!code.contains("let decoded:"), "{code}");
    assert!(
        code.contains("let ledger_sequence: u32"),
        "Use the actual ledger operation as the local name: {code}"
    );
}

#[test]
fn void_result_guards_preserve_exact_tag_validation() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module (memory (export "memory") 1)
      (func (export "void_guard") (param i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 2 i64.ne if unreachable end
        i64.const 2))"#,
        &[("void_guard", vec![("result", Ty::Val)], Ty::Void)],
    );
    let code = lift_sdk(&wasm).expect("Void guards must not make nested call results unavailable");
    assert!(code.contains("try_from_val"), "{code}");
}

fn signed_encoder_fixture(change: &str) -> Vec<u8> {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let decoder = r#"
      (func $decode (param $p i32) (param $v i64)
        local.get $v i64.const 255 i64.and i64.const 69 i64.eq
        if
          local.get $p local.get $v call $hi i64.store offset=24
          local.get $p local.get $v call $lo i64.store offset=16
          local.get $p i64.const 0 i64.store
        else local.get $v i64.const 255 i64.and i64.const 11 i64.eq
          if
            local.get $p local.get $v i64.const 63 i64.shr_s i64.store offset=24
            local.get $p local.get $v i64.const 8 i64.shr_s i64.store offset=16
            local.get $p i64.const 0 i64.store
          else
            local.get $p i64.const 34359740419 i64.store offset=8
            local.get $p i64.const 1 i64.store
          end
        end)
    "#;
    let encoder = r#"(func $encode (param $lo i64) (param $hi i64) (result i64)
        local.get $lo i64.const 63 i64.shr_s local.get $hi i64.xor i64.const 0 i64.ne
        local.get $lo i64.const -36028797018963968 i64.sub i64.const 72057594037927935 i64.gt_u
        i32.or i32.eqz if (result i64)
          local.get $lo i64.const 8 i64.shl i64.const 11 i64.or
        else local.get $hi local.get $lo call $encode_object end)"#;
    let encoder = match change {
        "wrong-sign" => encoder.replacen("const 63", "const 62", 1),
        "wrong-bound" => encoder.replace("72057594037927935", "72057594037927934"),
        "wrong-tag" => encoder.replace("const 11", "const 10"),
        "wrong-limbs" => encoder.replace(
            "local.get $hi local.get $lo call $encode_object",
            "local.get $lo local.get $hi call $encode_object",
        ),
        _ => encoder.to_string(),
    };
    let wat = format!(
        r#"(module
      (import "i" "7" (func $lo (param i64) (result i64)))
      (import "i" "8" (func $hi (param i64) (result i64)))
      (import "i" "6" (func $encode_object (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      {decoder} {encoder}
      (func (export "signed_roundtrip") (param i64) (result i64)
        i32.const 0 local.get 0 call $decode
        i32.const 0 i64.load i64.const 1 i64.eq if unreachable end
        i32.const 0 i64.load offset=16 i32.const 0 i64.load offset=24 call $encode))"#
    );
    let name = if change.is_empty() {
        "signed_roundtrip"
    } else {
        "malformed_encoder"
    };
    let wat = wat.replace("export \"signed_roundtrip\"", &format!("export \"{name}\""));
    with_functions(&wat, &[(name, vec![("amount", Ty::I128)], Ty::I128)])
}
#[test]
fn signed_encoder_requires_both_limb_relations_exact_range_and_tag() {
    let code = lift_sdk(&signed_encoder_fixture("")).unwrap();
    assert!(code.contains("amount"));
    for mutation in ["wrong-sign", "wrong-bound", "wrong-tag", "wrong-limbs"] {
        let report =
            stellar_wasm_lifter::lift_sdk_report(&signed_encoder_fixture(mutation)).unwrap();
        assert!(
            report.code.is_none(),
            "Do not summarize altered encoder {mutation}: {:?}",
            report.functions
        );
    }
}
#[test]
fn fresh_host_reads_are_not_folded_using_an_earlier_predicate() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (import "l" "_" (func $set (param i64 i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "fresh_predicate") (result i64) (local $first i64)
        i64.const 4 i64.const 2 call $has local.set $first
        i64.const 4 i64.const 4294967300 i64.const 2 call $set drop
        i64.const 4 i64.const 2 call $has local.get $first i64.ne
        if (result i64) i64.const 1 else i64.const 0 end))"#,
        &[("fresh_predicate", vec![], Ty::Bool)],
    );
    let code = lift_sdk(&wasm).unwrap();
    assert_eq!(
        code.matches(".has(").count(),
        2,
        "Read again after the write: {code}"
    );
    assert!(code.contains("exists_2"), "{code}");
}

fn map_field_wasm() -> Vec<u8> {
    use stellar_xdr::curr::{ScSpecTypeDef as Ty, ScSpecTypeMap};
    with_functions(
        r#"(module
      (import "m" "a" (func $unpack (param i64 i64 i64 i64) (result i64)))
      (memory (export "memory") 1)
      (data (i32.const 64) "count")
      (data (i32.const 128) "\40\00\00\00\05\00\00\00")
      (func (export "map_field") (param i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 76 i64.ne if unreachable end
        local.get 0 i64.const 549755813892 i64.const 1099511627780 i64.const 4294967300 call $unpack drop
        i32.const 256 i64.load))"#,
        &[(
            "map_field",
            vec![(
                "record",
                Ty::Map(Box::new(ScSpecTypeMap {
                    key_type: Box::new(Ty::Val),
                    value_type: Box::new(Ty::Val),
                })),
            )],
            Ty::Val,
        )],
    )
}
#[test]
fn map_unpack_preserves_exact_key_shape_validation() {
    let code =
        lift_sdk(&map_field_wasm()).expect("Decode the original field without changing map errors");
    assert!(code.contains("map_unpack_to_slice"), "{code}");
    assert!(code.contains("count"), "{code}");
}
#[test]
fn map_linear_construction_keeps_actual_keys_and_values() {
    use stellar_xdr::curr::{ScSpecTypeDef as Ty, ScSpecTypeMap};
    let wasm = with_functions(
        r#"(module
      (import "m" "9" (func $new (param i64 i64 i64) (result i64)))
      (memory (export "memory") 1)
      (data (i32.const 64) "count")
      (data (i32.const 128) "\40\00\00\00\05\00\00\00")
      (func (export "map_build") (param i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 4 i64.ne if unreachable end
        i32.const 256 local.get 0 i64.store
        i64.const 549755813892 i64.const 1099511627780 i64.const 4294967300 call $new))"#,
        &[(
            "map_build",
            vec![("count", Ty::U32)],
            Ty::Map(Box::new(ScSpecTypeMap {
                key_type: Box::new(Ty::Val),
                value_type: Box::new(Ty::Val),
            })),
        )],
    );
    let code = lift_sdk(&wasm).expect("Construct the actual map");
    assert!(code.contains("count"));
    assert!(code.contains("Map"));
}
#[test]
fn map_get_has_and_immutable_put_preserve_host_semantics() {
    use stellar_xdr::curr::{ScSpecTypeDef as Ty, ScSpecTypeMap};
    let wasm = with_functions(
        r#"(module
      (import "m" "1" (func $get (param i64 i64) (result i64)))
      (import "m" "0" (func $put (param i64 i64 i64) (result i64)))
      (import "m" "4" (func $has (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "map_lookup") (param i64 i64) (result i64) (local i64)
        local.get 0 i64.const 255 i64.and i64.const 76 i64.ne if unreachable end
        local.get 0 local.get 1 i64.const 4 call $put local.set 2
        local.get 0 local.get 1 call $has drop
        local.get 2 local.get 1 call $get)
      (func (export "map_read") (param i64 i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 76 i64.ne if unreachable end
        local.get 0 local.get 1 call $get)
      (func (export "map_unchanged") (param i64 i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 76 i64.ne if unreachable end
        local.get 0 local.get 1 i64.const 4 call $put drop
        local.get 0 local.get 1 call $has))"#,
        &[(
            "map_lookup",
            vec![
                (
                    "record",
                    Ty::Map(Box::new(ScSpecTypeMap {
                        key_type: Box::new(Ty::Val),
                        value_type: Box::new(Ty::Val),
                    })),
                ),
                ("key", Ty::Val),
            ],
            Ty::Val,
        )],
    );
    let mut wasm = wasm;
    for (name, ty) in [("map_read", Ty::Val), ("map_unchanged", Ty::Bool)] {
        let extra = ScSpecEntry::FunctionV0(stellar_xdr::curr::ScSpecFunctionV0 {
            doc: "".try_into().unwrap(),
            name: name.try_into().unwrap(),
            inputs: vec![
                stellar_xdr::curr::ScSpecFunctionInputV0 {
                    doc: "".try_into().unwrap(),
                    name: "record".try_into().unwrap(),
                    type_: Ty::Map(Box::new(ScSpecTypeMap {
                        key_type: Box::new(Ty::Val),
                        value_type: Box::new(Ty::Val),
                    })),
                },
                stellar_xdr::curr::ScSpecFunctionInputV0 {
                    doc: "".try_into().unwrap(),
                    name: "key".try_into().unwrap(),
                    type_: Ty::Val,
                },
            ]
            .try_into()
            .unwrap(),
            outputs: vec![ty].try_into().unwrap(),
        });
        wasm.push(0);
        wasm_encoder::CustomSection {
            name: "contractspecv0".into(),
            data: extra.to_xdr(Limits::none()).unwrap().into(),
        }
        .encode(&mut wasm);
    }
    if let Ok(root) = std::env::var("STELLAR_SDK_REGRESSION_FIXTURES") {
        std::fs::write(
            std::path::Path::new(&root).join("map_lookup/original.wasm"),
            &wasm,
        )
        .unwrap();
    }
    let code = lift_sdk(&wasm).expect("Map operations keep their original host behavior");
    assert!(code.contains("get_unchecked"));
    assert!(code.contains(".clone()"));
}

#[test]
fn struct_results_require_the_exact_executable_field_set() {
    use stellar_xdr::curr::{ScSpecTypeDef as Ty, ScSpecTypeUdt, ScSpecUdtStructFieldV0};
    let wasm = with_functions(
        r#"(module
      (import "m" "9" (func $new (param i64 i64 i64) (result i64)))
      (memory (export "memory") 1)
      (data (i32.const 64) "countowner")
      (data (i32.const 128) "\40\00\00\00\05\00\00\00\45\00\00\00\05\00\00\00")
      (func (export "struct_result") (param i64 i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 4 i64.ne if unreachable end
        local.get 1 i64.const 255 i64.and i64.const 77 i64.ne if unreachable end
        i32.const 256 local.get 0 i64.store
        i32.const 264 local.get 1 i64.store
        i64.const 549755813892 i64.const 1099511627780 i64.const 8589934596 call $new))"#,
        &[(
            "struct_result",
            vec![("count", Ty::U32), ("owner", Ty::Address)],
            Ty::Udt(ScSpecTypeUdt {
                name: "Config".try_into().unwrap(),
            }),
        )],
    );
    for wrong in [false, true] {
        let mut bytes = wasm.clone();
        let def = ScSpecEntry::UdtStructV0(ScSpecUdtStructV0 {
            doc: "".try_into().unwrap(),
            lib: "".try_into().unwrap(),
            name: "Config".try_into().unwrap(),
            fields: vec![
                ScSpecUdtStructFieldV0 {
                    doc: "".try_into().unwrap(),
                    name: if wrong { "missing" } else { "count" }.try_into().unwrap(),
                    type_: Ty::U32,
                },
                ScSpecUdtStructFieldV0 {
                    doc: "".try_into().unwrap(),
                    name: "owner".try_into().unwrap(),
                    type_: Ty::Address,
                },
            ]
            .try_into()
            .unwrap(),
        });
        bytes.push(0);
        wasm_encoder::CustomSection {
            name: "contractspecv0".into(),
            data: def.to_xdr(Limits::none()).unwrap().into(),
        }
        .encode(&mut bytes);
        let report = stellar_wasm_lifter::lift_sdk_report(&bytes).unwrap();
        if wrong {
            assert!(
                report.code.is_none(),
                "Metadata must not invent a missing field"
            );
        } else {
            let code = report.code.expect("Recover actual struct fields");
            assert!(code.contains("Config {"), "{code}");
            if let Ok(root) = std::env::var("STELLAR_SDK_REGRESSION_FIXTURES") {
                let path = std::path::Path::new(&root).join("struct_result/original.wasm");
                std::fs::write(path, &bytes).unwrap();
            }
        }
    }
}

fn wide_decode_error_wasm(malformed: u8) -> Vec<u8> {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wat = r#"(module
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (import "l" "1" (func $get (param i64 i64) (result i64)))
      (import "i" "7" (func $lo (param i64) (result i64)))
      (import "i" "8" (func $hi (param i64) (result i64)))
      (memory (export "memory") 1)
      (func $decode (param $p i32) (param $v i64)
        local.get $v i64.const 255 i64.and i64.const 69 i64.eq
        if
          local.get $p local.get $v call $hi i64.store offset=24
          local.get $p local.get $v call $lo i64.store offset=16
          local.get $p i64.const 0 i64.store
        else local.get $v i64.const 255 i64.and i64.const 11 i64.eq
          if
            local.get $p local.get $v i64.const 63 i64.shr_s i64.store offset=24
            local.get $p local.get $v i64.const 8 i64.shr_s i64.store offset=16
            local.get $p i64.const 0 i64.store
          else
            local.get $p i64.const 34359740419 i64.store offset=8
            local.get $p i64.const 1 i64.store
          end
        end)
      (func (export "decode_error") (result i64)
        i64.const 253576579652878 i64.const 2 call $has i64.eqz if unreachable end
        i32.const 0 i64.const 253576579652878 i64.const 2 call $get call $decode
        i32.const 0 i64.load i64.const 1 i64.eq
        if (result i64)
          i32.const 0 i64.load offset=8 i64.const 32 i64.shr_u i64.const 32 i64.shl i64.const 4 i64.or
        else i64.const 4 end))"#;
    let wat = if malformed == 2 {
        wat.replacen("local.get $p local.get $v call $hi", "local.get $v i32.wrap_i64 i32.const 69 i32.ne if unreachable end local.get $p local.get $v call $hi", 1)
    } else if malformed != 0 {
        wat.replace(
            "local.get $v i64.const 255 i64.and",
            "local.get $v i32.wrap_i64 i64.extend_i32_u",
        )
    } else {
        wat.into()
    };
    let name = if malformed != 0 {
        "malformed_decode"
    } else {
        "decode_error"
    };
    let wat = wat.replace("export \"decode_error\"", &format!("export \"{name}\""));
    with_functions(&wat, &[(name, vec![], Ty::U32)])
}

#[test]
fn small_numeric_payload_bits_cannot_be_assumed_zero_in_a_tag_proof() {
    let wasm = wide_decode_error_wasm(1);
    let report = stellar_wasm_lifter::lift_sdk_report(&wasm).unwrap();
    assert!(
        report.code.is_none(),
        "A full low-word test is not a tag-byte test: {:?}",
        report.functions
    );
}

#[test]
fn numeric_object_padding_is_not_inferred_from_its_tag() {
    let wasm = wide_decode_error_wasm(2);
    let report = stellar_wasm_lifter::lift_sdk_report(&wasm).unwrap();
    assert!(
        report.code.is_none(),
        "Only the tag byte is known for an abstract object: {:?}",
        report.functions
    );
}

#[test]
fn failed_wide_decoding_preserves_its_actual_error_slot() {
    let wasm = wide_decode_error_wasm(0);
    let code =
        lift_sdk(&wasm).expect("A decoder failure must preserve its actual result union error");
    assert!(
        code.contains("8u32"),
        "The original writes error code 8, not stale memory: {code}"
    );
}

#[test]
fn production_conditional_swap_recovers_its_complete_sdk_without_filling_holes() {
    let path=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/196c8249a203dcdc1fd4e7381472cb37a960adaf6d2f1c7a069b93f3bdea68a2/original.wasm");
    let wasm = std::fs::read(path).unwrap();
    let report = stellar_wasm_lifter::lift_sdk_report(&wasm).unwrap();
    assert!(
        report.complete,
        "No method can remain missing: {:?}",
        report.functions
    );
    let code = report.code.unwrap();
    for expected in [
        "pub fn swap_if",
        "require_auth",
        "invoke_contract",
        "expect_min_balance",
        "out_min",
    ] {
        assert!(code.contains(expected), "{code}");
    }
    assert!(
        !code.contains("try_from_val"),
        "Nested decoder boilerplate should be a typed invocation: {code}"
    );
    assert!(!code.contains("Default::default"));
}

#[test]
fn missing_storage_errors_are_not_replaced_by_sdk_unwrap_panics() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "l" "1" (func $get (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "missing_entry") (result i64) (local $stored i64)
        i64.const 253576579652878 i64.const 2 call $get local.tee $stored
        i64.const 255 i64.and i64.const 77 i64.ne if unreachable end local.get $stored))"#,
        &[("missing_entry", vec![], Ty::Address)],
    );
    let report = stellar_wasm_lifter::lift_sdk_report(&wasm).unwrap();
    assert!(
        !report.complete,
        "Storage/MissingValue must not become WasmVm/InvalidAction"
    );
    assert!(report.code.is_none());
}

#[test]
fn a_presence_check_for_another_key_or_a_removed_key_is_not_proof() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    for operation in ["i64.const 4 i64.const 2 call $get", "i64.const 253576579652878 i64.const 2 call $erase drop i64.const 253576579652878 i64.const 2 call $get"] {
      let wat=format!(r#"(module
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (import "l" "1" (func $get (param i64 i64) (result i64)))
      (import "l" "2" (func $erase (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "checked_key") (result i64)
        i64.const 253576579652878 i64.const 2 call $has i64.eqz if unreachable end
        {operation}))"#);
      let wasm=with_functions(&wat,&[("checked_key",vec![],Ty::Val)]);
      let report=stellar_wasm_lifter::lift_sdk_report(&wasm).unwrap();
      assert!(report.code.is_none(),"A presence proof is specific to both key and state");
    }
}

#[test]
fn storage_removal_keeps_the_real_key_operation() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "l" "2" (func $erase (param i64 i64) (result i64)))
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "erase") (result i64)
        i64.const 253576579652878 i64.const 1 call $erase drop
        i64.const 253576579652878 i64.const 1 call $has))"#,
        &[("erase", vec![], Ty::Bool)],
    );
    assert!(lift_sdk(&wasm)
        .expect("Remove the actual persistent key")
        .contains(".remove("));
}
#[test]
fn storage_ttl_uses_actual_dynamic_thresholds() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "l" "7" (func $extend (param i64 i64 i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "touch") (param i64 i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 4 i64.ne if unreachable end
        local.get 1 i64.const 255 i64.and i64.const 4 i64.ne if unreachable end
        i64.const 253576579652878 i64.const 1 local.get 0 local.get 1 call $extend))"#,
        &[(
            "touch",
            vec![("threshold", Ty::U32), ("extend_to", Ty::U32)],
            Ty::Void,
        )],
    );
    assert!(lift_sdk(&wasm)
        .expect("Use dynamic thresholds without fabricating a reserve/TTL")
        .contains("extend_ttl"));
}
#[test]
fn object_comparison_keeps_real_address_identity() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "x" "0" (func $compare (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "same_address") (param i64 i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 77 i64.ne if unreachable end
        local.get 1 i64.const 255 i64.and i64.const 77 i64.ne if unreachable end
        local.get 0 local.get 1 call $compare i64.eqz
        if (result i64) i64.const 1 else i64.const 0 end))"#,
        &[(
            "same_address",
            vec![("left", Ty::Address), ("right", Ty::Address)],
            Ty::Bool,
        )],
    );
    let code = lift_sdk(&wasm).expect("Compare actual address identities");
    assert!(code.contains("if left == right"), "{code}");
    assert!(!code.contains("let comparison"), "{code}");
}

#[test]
fn address_guard_fixture_uses_six_direct_comparisons_without_numeric_dispatch() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let operations = [
        ("eq", "=="),
        ("ne", "!="),
        ("lt_s", "<"),
        ("le_s", "<="),
        ("gt_s", ">"),
        ("ge_s", ">="),
    ];
    let mut bodies = String::new();
    let mut definitions = Vec::new();
    for (index, (instruction, _)) in operations.iter().enumerate() {
        let name = format!("guard_{index}");
        bodies.push_str(&format!(
            r#"(func (export "{name}") (param i64 i64) (result i64)
            local.get 0 i64.const 255 i64.and i64.const 77 i64.ne if unreachable end
            local.get 1 i64.const 255 i64.and i64.const 77 i64.ne if unreachable end
            local.get 0 local.get 1 call $compare i64.const 0 i64.{instruction}
            if i64.const 30064771075 call $fail drop unreachable end i64.const 2)"#
        ));
        definitions.push((
            name,
            vec![("left", Ty::Address), ("right", Ty::Address)],
            Ty::Void,
        ));
    }
    let wasm = with_functions(
        &format!(
            r#"(module
        (import "x" "0" (func $compare (param i64 i64) (result i64)))
        (import "x" "5" (func $fail (param i64) (result i64)))
        (memory (export "memory") 1) {bodies})"#
        ),
        &definitions
            .iter()
            .map(|(n, a, r)| (n.as_str(), a.clone(), r.clone()))
            .collect::<Vec<_>>(),
    );
    let code = lift_sdk(&wasm).unwrap();
    assert!(!code.contains("let comparison"), "{code}");
    for (_, operator) in operations {
        assert!(
            code.contains(&format!("if left {operator} right")),
            "{code}"
        );
    }
    if let Ok(root) = std::env::var("STELLAR_SDK_REGRESSION_FIXTURES") {
        let root = std::path::Path::new(&root).join("address_guards");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("original.wasm"), wasm).unwrap();
    }
}

#[test]
fn production_authority_guard_has_a_direct_address_condition() {
    // Exercise the actual CLI on its normal main-thread stack. The large
    // production input overflows libtest's small worker-thread stack; no
    // engine/host budget or stack limit is increased for this test.
    let input = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/decompiler/sdk-tail-returns-2026-11-12/top100/programs/22dff7242d2bc0ea4a4727b4b2cac33b188304d5945740ad24d8a33a5d22741e/original.wasm");
    let output =
        std::env::temp_dir().join(format!("stellar-authority-guard-{}.rs", std::process::id()));
    let result = std::process::Command::new(env!("CARGO_BIN_EXE_stellar-wasm-lifter"))
        .arg("--sdk-report")
        .arg(input)
        .arg(&output)
        .output()
        .unwrap();
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
    let report: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&output).unwrap()).unwrap();
    let code = report["code"]
        .as_str()
        .expect("The real contract has recovered methods");
    std::fs::remove_file(output).unwrap();
    assert!(code.contains("if admin != stored_admin.clone()"), "{code}");
    assert!(!code.contains("let comparison"), "{code}");
}

#[test]
fn encoded_u32_masks_and_comparisons_preserve_the_payload_range() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    for (name, body) in [
        (
            "masked",
            "local.get 0 i64.const -4294967296 i64.and i64.eqz",
        ),
        ("bounded", "local.get 0 i64.const 279172874239 i64.le_u"),
        ("signed", "local.get 0 i64.const 0 i64.lt_s"),
    ] {
        let wat = format!("(module (memory (export \"memory\") 1) (func (export \"{name}\") (param i64) (result i64) local.get 0 i64.const 255 i64.and i64.const 4 i64.ne if unreachable end {body} if (result i64) i64.const 1 else i64.const 0 end))");
        let wasm = with_functions(&wat, &[(name, vec![("value", Ty::U32)], Ty::Bool)]);
        let code = lift_sdk(&wasm).expect(
            "Recover comparison semantics of the encoded integer, including its signed high word",
        );
        assert!(code.contains("value"));
        assert!(!code.contains("Default::default"));
    }
}

#[test]
fn reversed_tag_guards_and_boolean_negation_are_not_missing_methods() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "l" "1" (func $get (param i64 i64) (result i64)))
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "reversed") (result i64) (local $stored i64)
        i64.const 253576579652878 i64.const 2 call $has i64.eqz if unreachable end
        i64.const 253576579652878 i64.const 2 call $get local.set $stored
        i64.const 77 local.get $stored i64.const 255 i64.and i64.ne if unreachable end
        local.get $stored))"#,
        &[("reversed", vec![], Ty::Address)],
    );
    assert!(lift_sdk(&wasm).is_ok());
    let wasm = with_functions(
        r#"(module
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "negated") (result i64)
        i64.const 253576579652878 i64.const 2 call $has i32.wrap_i64 i32.const 1 i32.xor i64.extend_i32_u))"#,
        &[("negated", vec![], Ty::Bool)],
    );
    let code = lift_sdk(&wasm)
        .expect("Invert a proven 0/1 result without guessing arbitrary integer bits");
    assert!(code.contains('!'));
}

#[test]
fn partial_i64_stores_keep_only_the_written_low_bytes() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module (memory (export "memory") 1)
      (func (export "packed_stores") (result i64)
        i32.const 0 i64.const -1 i64.store32
        i32.const 0 i64.load32_u i64.const 32 i64.shl i64.const 4 i64.or))"#,
        &[("packed_stores", vec![], Ty::U32)],
    );
    assert!(lift_sdk(&wasm)
        .expect("Preserve the actual four bytes of an i64 store32")
        .contains("u32::MAX"));
}

#[test]
fn guarded_storage_reads_recover_addresses_and_bools_without_guessing_the_type() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "l" "1" (func $get (param i64 i64) (result i64)))
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "owner") (result i64) (local $stored i64)
        i64.const 253576579652878 i64.const 2 call $has i64.eqz if unreachable end
        i64.const 253576579652878 i64.const 2 call $get local.tee $stored
        i32.wrap_i64 i32.const 255 i32.and i32.const 77 i32.ne if unreachable end
        local.get $stored))"#,
        &[("owner", vec![], Ty::Address)],
    );
    let code = lift_sdk(&wasm).expect("Retain the actual address conversion guard");
    assert!(code.contains("Address"));
    assert!(code.contains(".get"));
    let wasm = with_functions(
        r#"(module
      (import "l" "1" (func $get (param i64 i64) (result i64)))
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "flag") (result i64) (local $stored i64)
        i64.const 253576579652878 i64.const 2 call $has i64.eqz if unreachable end
        i64.const 253576579652878 i64.const 2 call $get local.set $stored
        local.get $stored i64.eqz if (result i64) local.get $stored
        else local.get $stored i64.const 1 i64.ne if unreachable end local.get $stored end))"#,
        &[("flag", vec![], Ty::Bool)],
    );
    let code = lift_sdk(&wasm).expect("Both valid bool cases are proved by the executable");
    assert!(code.contains("bool"));
}

#[test]
fn unguarded_storage_metadata_cannot_invent_a_typed_return() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "l" "1" (func $get (param i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "unchecked") (result i64)
        i64.const 253576579652878 i64.const 2 call $get))"#,
        &[("unchecked", vec![], Ty::Address)],
    );
    assert!(lift_sdk(&wasm).is_err());
}

#[test]
fn compiler_branch_tables_keep_all_cases_and_the_default() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (memory (export "memory") 1)
      (func (export "choose") (param i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 4 i64.ne if unreachable end
        block $other block $one block $zero
          local.get 0 i64.const 32 i64.shr_u i32.wrap_i64 br_table $zero $one $other
        end i64.const 30064771076 return
        end i64.const 47244640260 return
        end i64.const 55834574852))"#,
        &[("choose", vec![("mode", Ty::U32)], Ty::U32)],
    );
    let code = lift_sdk(&wasm).expect("Recover every switch case, including the default");
    for value in ["7u32", "11u32", "13u32"] {
        assert!(code.contains(value), "{code}");
    }
    assert!(code.contains("mode"));
    assert!(!code.contains("Default::default"));
}

#[test]
fn u32_payload_memory_reads_preserve_large_unsigned_values() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (memory (export "memory") 1)
      (func (export "roundtrip") (param i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 4 i64.ne if unreachable end
        i32.const 0 local.get 0 i64.store
        i32.const 4 i32.load i64.extend_i32_u i64.const 32 i64.shl i64.const 4 i64.or))"#,
        &[("roundtrip", vec![("value", Ty::U32)], Ty::U32)],
    );
    let code = lift_sdk(&wasm).expect("Read the stored payload instead of inventing zero");
    assert!(code.contains("value"));
    assert!(!code.contains("0u32"));
}

#[test]
fn unsigned_narrow_loads_into_i64_are_not_truncated_to_i32() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (memory (export "memory") 1) (data (i32.const 0) "\ff\ff\ff\ff")
      (func (export "byte") (result i64)
        i32.const 0 i64.load8_u i64.const 32 i64.shl i64.const 4 i64.or)
      (func (export "word") (result i64)
        i32.const 0 i64.load32_u i64.const 32 i64.shl i64.const 4 i64.or))"#,
        &[("byte", vec![], Ty::U32), ("word", vec![], Ty::U32)],
    );
    let code = lift_sdk(&wasm).expect("Recover both zero-extending load widths");
    assert!(code.contains("255u32"));
    assert!(code.contains("u32::MAX"));
}

#[test]
fn ledger_reads_and_collection_lengths_are_actual_sdk_calls() {
    use stellar_xdr::curr::{ScSpecTypeDef as Ty, ScSpecTypeVec};
    let wasm = with_functions(
        r#"(module
      (import "x" "3" (func $sequence (result i64)))
      (import "b" "8" (func $bytes_len (param i64) (result i64)))
      (import "v" "3" (func $vec_len (param i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "sequence") (result i64) call $sequence)
      (func (export "bytes_length") (param i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 72 i64.ne if unreachable end
        local.get 0 call $bytes_len)
      (func (export "vector_length") (param i64) (result i64)
        local.get 0 i64.const 255 i64.and i64.const 75 i64.ne if unreachable end
        local.get 0 call $vec_len))"#,
        &[
            ("sequence", vec![], Ty::U32),
            ("bytes_length", vec![("bytes", Ty::Bytes)], Ty::U32),
            (
                "vector_length",
                vec![(
                    "values",
                    Ty::Vec(Box::new(ScSpecTypeVec {
                        element_type: Box::new(Ty::Val),
                    })),
                )],
                Ty::U32,
            ),
        ],
    );
    let code = lift_sdk(&wasm).expect("Real host reads become SDK reads");
    assert!(code.contains("ledger().sequence()"));
    assert!(code.contains("bytes.len()"));
    assert!(code.contains("values.len()"));
}

#[test]
fn contract_failure_retains_the_actual_error_code() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let wasm = with_functions(
        r#"(module
      (import "x" "5" (func $fail (param i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "reject") (result i64) i64.const 30064771075 call $fail drop unreachable))"#,
        &[("reject", vec![], Ty::Void)],
    );
    let code = lift_sdk(&wasm).expect("Preserve a contract error rather than a generic panic");
    assert!(code.contains("panic_with_error"));
    assert!(code.contains("from_contract_error(7"));
}

fn error_definition(name: &str, cases: &[(&str, u32)]) -> ScSpecEntry {
    use stellar_xdr::curr::{ScSpecUdtErrorEnumCaseV0, ScSpecUdtErrorEnumV0};
    ScSpecEntry::UdtErrorEnumV0(ScSpecUdtErrorEnumV0 {
        doc: "".try_into().unwrap(),
        lib: "".try_into().unwrap(),
        name: name.try_into().unwrap(),
        cases: cases
            .iter()
            .map(|(name, value)| ScSpecUdtErrorEnumCaseV0 {
                doc: "".try_into().unwrap(),
                name: (*name).try_into().unwrap(),
                value: *value,
            })
            .collect::<Vec<_>>()
            .try_into()
            .unwrap(),
    })
}

fn failure_with_entries(code: u32, entries: &[ScSpecEntry]) -> String {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let raw = (u64::from(code) << 32) | 3;
    let mut wasm = with_functions(
        &format!(
            r#"(module
          (import "x" "5" (func $fail (param i64) (result i64)))
          (memory (export "memory") 1)
          (func (export "reject_named") (result i64) i64.const {} call $fail drop unreachable))"#,
            raw as i64
        ),
        &[("reject_named", vec![], Ty::Void)],
    );
    wasm.push(0);
    wasm_encoder::CustomSection {
        name: "contractspecv0".into(),
        data: entries
            .iter()
            .flat_map(|e| e.to_xdr(Limits::none()).unwrap())
            .collect::<Vec<_>>()
            .into(),
    }
    .encode(&mut wasm);
    lift_sdk(&wasm).expect("Retain recovery independently of error-name availability")
}

#[test]
fn failure_uses_the_unique_retained_error_variant_and_discriminant() {
    let definitions = [
        error_definition("AccessError", &[("Unauthorized", 7)]),
        error_definition("StorageError", &[("Missing", 501)]),
    ];
    for entries in [
        definitions.to_vec(),
        definitions.into_iter().rev().collect(),
    ] {
        let code = failure_with_entries(7, &entries);
        assert!(
            code.contains("env.panic_with_error(AccessError::Unauthorized)"),
            "{code}"
        );
        assert!(code.contains("Unauthorized = 7"), "{code}");
        assert!(!code.contains("from_contract_error"), "{code}");
        assert!(
            !code.contains("enum StorageError"),
            "Unused unrelated errors stay hidden: {code}"
        );
    }
}

#[test]
fn failure_keeps_numeric_code_when_names_are_missing_or_ambiguous() {
    let unknown = failure_with_entries(
        7,
        &[error_definition("AccessError", &[("Unauthorized", 8)])],
    );
    assert!(unknown.contains("from_contract_error(7"), "{unknown}");
    let ambiguous = [
        error_definition("AccessError", &[("Unauthorized", 7)]),
        error_definition("StorageError", &[("Missing", 7)]),
    ];
    for entries in [ambiguous.to_vec(), ambiguous.into_iter().rev().collect()] {
        let code = failure_with_entries(7, &entries);
        assert!(
            code.contains("from_contract_error(7"),
            "Never pick the first matching enum: {code}"
        );
        assert!(
            !code.contains("enum AccessError") && !code.contains("enum StorageError"),
            "{code}"
        );
    }
}

#[test]
fn failure_does_not_resolve_through_quarantined_type_definitions() {
    let quarantined = failure_with_entries(
        7,
        &[
            error_definition("AccessError", &[("Unauthorized", 7)]),
            error_definition("AccessError", &[("Other", 8)]),
        ],
    );
    assert!(
        quarantined.contains("from_contract_error(7"),
        "A quarantined type cannot label a failure: {quarantined}"
    );
    let code = failure_with_entries(
        7,
        &[
            error_definition("AccessError", &[("Unauthorized", 7)]),
            error_definition("AccessError", &[("Other", 8)]),
            error_definition("StorageError", &[("Missing", 7)]),
        ],
    );
    assert!(
        code.contains("from_contract_error(7"),
        "Quarantining a type must not create false uniqueness: {code}"
    );
    assert!(!code.contains("enum StorageError"), "{code}");
}

#[test]
fn failure_does_not_use_an_ordinary_enum_as_a_contract_error() {
    use stellar_xdr::curr::{ScSpecUdtEnumCaseV0, ScSpecUdtEnumV0};
    let ordinary = ScSpecEntry::UdtEnumV0(ScSpecUdtEnumV0 {
        doc: "".try_into().unwrap(),
        lib: "".try_into().unwrap(),
        name: "Status".try_into().unwrap(),
        cases: vec![ScSpecUdtEnumCaseV0 {
            doc: "".try_into().unwrap(),
            name: "Closed".try_into().unwrap(),
            value: 7,
        }]
        .try_into()
        .unwrap(),
    });
    let code = failure_with_entries(7, &[ordinary]);
    assert!(
        code.contains("from_contract_error(7"),
        "An integer enum uses a different Val tag: {code}"
    );
    assert!(!code.contains("Status::Closed"), "{code}");
}

#[test]
fn failure_names_preserve_zero_and_maximum_contract_error_codes() {
    for (value, name) in [(0, "Zero"), (u32::MAX, "Maximum")] {
        let code = failure_with_entries(
            value,
            &[error_definition("BoundaryError", &[(name, value)])],
        );
        assert!(
            code.contains("#[repr(u32)]"),
            "Error discriminants must fit the complete contract-code domain on wasm32: {code}"
        );
        assert!(
            code.contains(&format!("env.panic_with_error(BoundaryError::{name})")),
            "{code}"
        );
        let tree = syn::parse_file(&code).unwrap();
        let definition = tree
            .items
            .iter()
            .find_map(|i| {
                if let syn::Item::Enum(e) = i {
                    Some(e)
                } else {
                    None
                }
            })
            .unwrap();
        let syn::Expr::Lit(lit) = &definition.variants[0].discriminant.as_ref().unwrap().1 else {
            panic!("A literal discriminant is required")
        };
        let syn::Lit::Int(n) = &lit.lit else {
            panic!("An integer discriminant is required")
        };
        assert_eq!(n.base10_parse::<u32>().unwrap(), value);
    }
}

#[test]
fn named_error_roundtrip_fixture_covers_exact_codes_and_numeric_fallbacks() {
    use stellar_xdr::curr::ScSpecTypeDef as Ty;
    let methods = [
        ("reject_zero", 0),
        ("reject_named", 7),
        ("reject_ambiguous", 8),
        ("reject_unknown", 9),
        ("reject_maximum", u32::MAX),
    ];
    let bodies = methods
        .iter()
        .map(|(name, code)| {
            format!(
                "(func (export {name:?}) (result i64) i64.const {} call $fail drop unreachable)",
                ((u64::from(*code) << 32) | 3) as i64
            )
        })
        .collect::<String>();
    let mut wasm = with_functions(
        &format!(
            r#"(module (import "x" "5" (func $fail (param i64) (result i64))) (memory (export "memory") 1) {bodies})"#
        ),
        &methods
            .iter()
            .map(|(name, _)| (*name, vec![], Ty::Void))
            .collect::<Vec<_>>(),
    );
    let definitions = [
        error_definition(
            "AccessError",
            &[("Zero", 0), ("Denied", 7), ("Maximum", u32::MAX)],
        ),
        error_definition("StorageError", &[("Missing", 8)]),
        error_definition("OtherError", &[("Other", 8)]),
    ];
    wasm.push(0);
    wasm_encoder::CustomSection {
        name: "contractspecv0".into(),
        data: definitions
            .iter()
            .flat_map(|e| e.to_xdr(Limits::none()).unwrap())
            .collect::<Vec<_>>()
            .into(),
    }
    .encode(&mut wasm);
    let code = lift_sdk(&wasm).unwrap();
    assert!(
        code.contains("AccessError::Denied")
            && code.contains("AccessError::Maximum")
            && code.contains("AccessError::Zero"),
        "{code}"
    );
    assert!(
        code.contains("from_contract_error(8") && code.contains("from_contract_error(9"),
        "{code}"
    );
    if let Ok(root) = std::env::var("STELLAR_SDK_REGRESSION_FIXTURES") {
        let root = std::path::Path::new(&root).join("error_codes");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("original.wasm"), wasm).unwrap();
    }
}

#[test]
fn unrelated_ambiguous_types_do_not_hide_recoverable_methods() {
    use stellar_xdr::curr::{ScSpecTypeDef as Ty, ScSpecUdtStructFieldV0};
    let mut wasm = with_functions(
        r#"(module (memory (export "memory") 1)
      (func (export "version") (result i64) i64.const 4294967300))"#,
        &[("version", vec![], Ty::U32)],
    );
    for ty in [Ty::U32, Ty::Bool] {
        let entry = ScSpecEntry::UdtStructV0(ScSpecUdtStructV0 {
            doc: "".try_into().unwrap(),
            lib: "".try_into().unwrap(),
            name: "Metadata".try_into().unwrap(),
            fields: vec![ScSpecUdtStructFieldV0 {
                doc: "".try_into().unwrap(),
                name: "value".try_into().unwrap(),
                type_: ty,
            }]
            .try_into()
            .unwrap(),
        });
        wasm.push(0);
        wasm_encoder::CustomSection {
            name: "contractspecv0".into(),
            data: entry.to_xdr(Limits::none()).unwrap().into(),
        }
        .encode(&mut wasm);
    }
    let code = lift_sdk(&wasm).expect("An unrelated, unused type ambiguity cannot hide version()");
    assert!(code.contains("pub fn version"));
    assert!(!code.contains("struct Metadata"));
}

#[test]
fn a_referenced_ambiguous_type_is_rejected_instead_of_selecting_a_definition() {
    use stellar_xdr::curr::{ScSpecTypeDef as Ty, ScSpecTypeUdt, ScSpecUdtStructFieldV0};
    let mut wasm = with_functions(
        r#"(module (memory (export "memory") 1)
      (func (export "version") (result i64) i64.const 4294967300)
      (func (export "metadata") (result i64) i64.const 4))"#,
        &[
            ("version", vec![], Ty::U32),
            (
                "metadata",
                vec![],
                Ty::Udt(ScSpecTypeUdt {
                    name: "Metadata".try_into().unwrap(),
                }),
            ),
        ],
    );
    for ty in [Ty::U32, Ty::Bool] {
        let entry = ScSpecEntry::UdtStructV0(ScSpecUdtStructV0 {
            doc: "".try_into().unwrap(),
            lib: "".try_into().unwrap(),
            name: "Metadata".try_into().unwrap(),
            fields: vec![ScSpecUdtStructFieldV0 {
                doc: "".try_into().unwrap(),
                name: "value".try_into().unwrap(),
                type_: ty,
            }]
            .try_into()
            .unwrap(),
        });
        wasm.push(0);
        wasm_encoder::CustomSection {
            name: "contractspecv0".into(),
            data: entry.to_xdr(Limits::none()).unwrap().into(),
        }
        .encode(&mut wasm);
    }
    let report =
        stellar_wasm_lifter::lift_sdk_report(&wasm).expect("Keep unrelated method coverage");
    assert!(!report.complete);
    assert!(report
        .functions
        .iter()
        .any(|f| f.name == "version" && f.recovered));
    assert!(report.functions.iter().any(|f| f.name == "metadata"
        && !f.recovered
        && f.reason.as_ref().is_some_and(|r| r.contains("ambiguous"))));
    assert!(!report.code.unwrap().contains("fn metadata"));
}

#[test]
fn official_hello_world_recovers_real_sdk_construction_without_vm_boilerplate() {
    let code = lift_sdk(include_bytes!(
        "../../../tests/fixtures/stellar-examples/hello_world/original.wasm"
    ))
    .expect("Recover the complete SDK method");
    assert!(code.contains("pub fn hello("));
    assert!(code.contains("String::from_str"));
    assert!(code.contains("\"Hello\""));
    assert!(code.contains("Vec::from_array"));
    for forbidden in [
        "todo!",
        "Default::default",
        "unimplemented!",
        "self.g0",
        "memory_mut",
        "func12",
        "wrapping_shl",
    ] {
        assert!(
            !code.contains(forbidden),
            "Unexpected low-level or unknown operation: {forbidden}"
        );
    }
}

#[test]
fn a_nontrivial_unrecovered_loop_is_never_replaced_with_identity_or_defaults() {
    let result = lift_sdk(include_bytes!(
        "../../../tests/fixtures/stellar-examples/alloc/original.wasm"
    ));
    assert!(
        result.is_err(),
        "An unsupported allocation/sum graph must not become `count`"
    );
}

#[test]
fn official_counter_recovers_storage_arithmetic_and_ttl() {
    let code = lift_sdk(include_bytes!(
        "../../../tests/fixtures/stellar-examples/increment/original.wasm"
    ))
    .expect("Recover the complete SDK counter");
    for required in [
        "pub fn increment(",
        "storage().instance()",
        "COUNTER",
        ".set(",
        "extend_ttl(50",
        "u32",
    ] {
        assert!(code.contains(required), "Missing {required}: {code}");
    }
    for forbidden in [
        "Default::default",
        "todo!",
        "wrapping_shl",
        "get_payload",
        "func4",
        "memory",
    ] {
        assert!(!code.contains(forbidden), "Unexpected {forbidden}");
    }
    assert!(
        code.contains("unwrap_or(0u32)"),
        "Fold only a proven equivalent missing-key branch"
    );
    assert!(
        code.contains("checked_add(1u32)"),
        "Present the original overflow guard as checked arithmetic"
    );
    assert!(
        !code.contains("try_from_val"),
        "Fold the duplicated storage conversion without losing type validation"
    );
}

#[test]
fn official_auth_counter_preserves_authorization_and_typed_storage_keys() {
    let code = lift_sdk(include_bytes!(
        "../../../tests/fixtures/stellar-examples/auth/original.wasm"
    ))
    .expect("Recover the authorized counter");
    // Spec shaking removes the private DataKey type name from this WASM.
    // Recover its actual encoded key without inventing a source type name.
    for required in [
        "user.require_auth()",
        "\"Counter\"",
        "user.clone()",
        "storage().persistent()",
        ".set(",
    ] {
        assert!(code.contains(required), "Missing {required}: {code}");
    }
    assert!(code.contains("checked_add(value)"));
    assert!(code.contains("user: Address"));
    assert!(code.contains("unwrap_or(0u32)"));
}

#[test]
fn official_error_counter_keeps_the_original_contract_error() {
    let code = lift_sdk(include_bytes!(
        "../../../tests/fixtures/stellar-examples/errors/original.wasm"
    ))
    .expect("Recover a typed contract error");
    assert!(code.contains("Result<u32, Error>"));
    assert!(code.contains("Error::LimitReached"));
    assert!(
        !code.contains("export = false"),
        "SDK 28 removed the export attribute option"
    );
}

#[test]
fn official_events_keep_both_static_topics_and_the_single_value_payload() {
    let code = lift_sdk(include_bytes!(
        "../../../tests/fixtures/stellar-examples/events/original.wasm"
    ))
    .expect("Recover the actual published event");
    for required in ["\"COUNTER\"", "\"increment\"", ".publish("] {
        assert!(code.contains(required), "Missing {required}");
    }
    assert!(code.contains("data_format = \"single-value\""));
    assert!(code.contains("topics = [\"COUNTER\", \"increment\"]"));
}

#[test]
fn malformed_type_identifiers_never_panic_the_browser_engine() {
    let mut wasm =
        include_bytes!("../../../tests/fixtures/stellar-examples/hello_world/original.wasm")
            .to_vec();
    let spec = ScSpecEntry::UdtStructV0(ScSpecUdtStructV0 {
        doc: "".try_into().unwrap(),
        lib: "".try_into().unwrap(),
        name: "123invalid".try_into().unwrap(),
        fields: Vec::new().try_into().unwrap(),
    });
    let data = spec.to_xdr(Limits::none()).unwrap();
    wasm.push(0);
    wasm_encoder::CustomSection {
        name: "contractspecv0".into(),
        data: data.into(),
    }
    .encode(&mut wasm);
    let result = std::panic::catch_unwind(|| lift_sdk(&wasm));
    assert!(
        result.is_ok(),
        "Untrusted identifiers must become an unavailable SDK view"
    );
    assert!(result.unwrap().is_err());
}

#[test]
fn metadata_cannot_shadow_the_generated_environment_or_contract() {
    for name in [
        "Env",
        "ReconstructedContract",
        "bool",
        "i32",
        "u32",
        "i64",
        "u64",
        "i128",
        "u128",
    ] {
        let mut wasm =
            include_bytes!("../../../tests/fixtures/stellar-examples/hello_world/original.wasm")
                .to_vec();
        let spec = ScSpecEntry::UdtStructV0(ScSpecUdtStructV0 {
            doc: "".try_into().unwrap(),
            lib: "".try_into().unwrap(),
            name: name.try_into().unwrap(),
            fields: Vec::new().try_into().unwrap(),
        });
        let data = spec.to_xdr(Limits::none()).unwrap();
        wasm.push(0);
        wasm_encoder::CustomSection {
            name: "contractspecv0".into(),
            data: data.into(),
        }
        .encode(&mut wasm);
        assert!(
            lift_sdk(&wasm).is_err(),
            "Reject the conflicting SDK type {name}"
        );
    }
}

#[test]
fn interface_metadata_must_not_change_the_executable_abi_or_accepted_argument_types() {
    use stellar_xdr::curr::{ScSpecFunctionInputV0, ScSpecFunctionV0, ScSpecTypeDef};
    for wat in [
        r#"(module (memory (export "memory") 1) (func (export "example") (result i64) i64.const 4))"#,
        r#"(module (memory (export "memory") 1) (func (export "example") (param i64) (result i64) i64.const 4))"#,
        // Rejecting a zero dummy handle is not proof that all wrong-typed
        // objects are rejected. A nonzero handle takes the successful path.
        r#"(module (memory (export "memory") 1)
          (func (export "example") (param i64) (result i64)
            local.get 0 i64.const 255 i64.and i64.const 4 i64.eq
            if (result i64) i64.const 4
            else local.get 0 i64.const 32 i64.shr_u i64.eqz
              if (result i64) unreachable else i64.const 4 end
            end))"#,
    ] {
        let mut wasm = wat::parse_str(wat).unwrap();
        let spec = ScSpecEntry::FunctionV0(ScSpecFunctionV0 {
            doc: "".try_into().unwrap(),
            name: "example".try_into().unwrap(),
            inputs: vec![ScSpecFunctionInputV0 {
                doc: "".try_into().unwrap(),
                name: "value".try_into().unwrap(),
                type_: ScSpecTypeDef::U32,
            }]
            .try_into()
            .unwrap(),
            outputs: vec![ScSpecTypeDef::U32].try_into().unwrap(),
        });
        let data = spec.to_xdr(Limits::none()).unwrap();
        wasm.push(0);
        wasm_encoder::CustomSection {
            name: "contractspecv0".into(),
            data: data.into(),
        }
        .encode(&mut wasm);
        assert!(lift_sdk(&wasm).is_err(),"Do not trust interface metadata to add an argument or reject values the original accepts");
    }
}

#[test]
fn unsupported_methods_are_reported_without_inventing_a_body() {
    let report = stellar_wasm_lifter::lift_sdk_report(include_bytes!(
        "../../../tests/fixtures/stellar-examples/alloc/original.wasm"
    ))
    .expect("Report coverage even when source recovery is unsupported");
    assert!(!report.complete);
    assert!(report.code.is_none());
    assert!(report
        .functions
        .iter()
        .any(|f| f.name == "sum" && !f.recovered && f.reason.is_some()));
    let report = stellar_wasm_lifter::lift_sdk_report(include_bytes!(
        "../../../tests/fixtures/stellar-examples/increment/original.wasm"
    ))
    .unwrap();
    assert!(report.complete);
    assert_eq!(
        report.code.unwrap(),
        lift_sdk(include_bytes!(
            "../../../tests/fixtures/stellar-examples/increment/original.wasm"
        ))
        .unwrap()
    );
}

#[test]
fn storage_read_timing_is_preserved_before_a_later_write() {
    use stellar_xdr::curr::{ScSpecFunctionV0, ScSpecTypeDef};
    let mut wasm = wat::parse_str(
        r#"(module
      (import "l" "0" (func $has (param i64 i64) (result i64)))
      (import "l" "_" (func $set (param i64 i64 i64) (result i64)))
      (memory (export "memory") 1)
      (func (export "previously_present") (result i64) (local $present i64)
        i64.const 253576579652878 i64.const 2 call $has local.set $present
        i64.const 253576579652878 i64.const 4294967300 i64.const 2 call $set drop
        local.get $present))"#,
    )
    .unwrap();
    let spec = ScSpecEntry::FunctionV0(ScSpecFunctionV0 {
        doc: "".try_into().unwrap(),
        name: "previously_present".try_into().unwrap(),
        inputs: Vec::new().try_into().unwrap(),
        outputs: vec![ScSpecTypeDef::Bool].try_into().unwrap(),
    });
    let data = spec.to_xdr(Limits::none()).unwrap();
    wasm.push(0);
    wasm_encoder::CustomSection {
        name: "contractspecv0".into(),
        data: data.into(),
    }
    .encode(&mut wasm);
    let code = lift_sdk(&wasm).unwrap();
    assert!(
        code.find(".has(").unwrap() < code.find(".set(").unwrap(),
        "Do not defer an observable read past a write: {code}"
    );
    assert!(code.contains("let has_counter: bool"), "{code}");
    assert!(code.contains("\n        has_counter\n"), "{code}");
}

#[test]
fn real_orion_admin_methods_are_recovered_with_their_auth_and_reinitialization_guards() {
    let report = stellar_wasm_lifter::lift_sdk_report(include_bytes!(
        "../../../tests/fixtures/decompiler/2026-11-07/yeet/original.wasm"
    ))
    .unwrap();
    for name in ["init", "update_admin"] {
        assert!(
            report
                .functions
                .iter()
                .any(|f| f.name == name && f.recovered),
            "{name}: {:?}",
            report.functions
        );
    }
    let code = report.code.unwrap();
    assert!(code.contains("require_auth"));
    assert!(
        !code.contains("enum AmmProtocol"),
        "An unrelated type must not obscure recovered admin methods"
    );
    assert!(
        !code.contains("try_from_val"),
        "Present the preserved address guard as a typed SDK storage read"
    );
    assert!(code.contains("panic!"));
    assert!(!code.contains("Default::default"));
    assert!(!report.complete, "Do not call a partial contract complete");
}
