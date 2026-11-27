//! Exact host comparisons for dense maps and struct construction.
use super::sdk_complete::invoke;
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig},
    Address, Bytes, Env, IntoVal, Map, Symbol, Val, Vec,
};
fn root() -> std::path::PathBuf {
    std::env::var_os("STELLAR_SDK_MAP_EVIDENCE_ROOT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../docs/decompilation-roundtrip/sdk-maps-2026-11-10")
        })
        .join("regressions")
}
fn run(name: &str, rebuilt: bool, scenario: &str) -> Value {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    env.mock_all_auths();
    let creator = Address::generate(&env);
    let owner = Address::generate(&env);
    let wasm = std::fs::read(
        root()
            .join(if ["map_read", "map_unchanged"].contains(&name) {
                "map_lookup"
            } else {
                name
            })
            .join(if rebuilt {
                "rebuilt.wasm"
            } else {
                "original.wasm"
            }),
    )
    .unwrap();
    let hash = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
    env.cost_estimate().budget().reset_default();
    let id = env
        .deployer()
        .with_address(creator, [0; 32])
        .deploy_contract(soroban_sdk::ContractExecutable::Wasm(hash), ());
    let mut map = Map::<Val, Val>::new(&env);
    let key = Symbol::new(&env, "count").into_val(&env);
    if scenario != "missing" {
        map.set(
            key,
            if scenario == "wrong-value" {
                true.into_val(&env)
            } else {
                u32::MAX.into_val(&env)
            },
        );
    }
    if scenario == "extra" {
        map.set(
            Symbol::new(&env, "extra").into_val(&env),
            7u32.into_val(&env),
        );
    }
    if scenario == "wrong-key" {
        map = Map::new(&env);
        map.set(5u32.into_val(&env), 9u32.into_val(&env));
    }
    let input: Val = if scenario == "wrong-map" {
        false.into_val(&env)
    } else {
        map.clone().into_val(&env)
    };
    let number: Val = if scenario == "invalid" {
        false.into_val(&env)
    } else {
        u32::MAX.into_val(&env)
    };
    let args: Vec<Val> = match name {
        "map_field" => Vec::from_array(&env, [input]),
        "map_build" => Vec::from_array(&env, [number]),
        "map_lookup" | "map_read" | "map_unchanged" => Vec::from_array(&env, [input, key]),
        "struct_result" => Vec::from_array(&env, [number, owner.into_val(&env)]),
        _ => panic!("Unknown fixture"),
    };
    invoke(&env, &id, name, args)
}
#[test]
fn map_and_struct_sdk_rebuilds_keep_values_and_exact_errors() {
    for (name, scenarios) in [
        (
            "map_field",
            &[
                "normal",
                "missing",
                "extra",
                "wrong-key",
                "wrong-value",
                "wrong-map",
            ][..],
        ),
        ("map_build", &["normal", "invalid"][..]),
        (
            "map_lookup",
            &["normal", "missing", "extra", "wrong-key"][..],
        ),
        ("map_read", &["normal", "missing", "wrong-key"][..]),
        ("map_unchanged", &["normal", "missing", "wrong-key"][..]),
        ("struct_result", &["normal", "invalid"][..]),
    ] {
        let mut rows = std::vec![];
        for scenario in scenarios {
            let a = run(name, false, scenario);
            let b = run(name, true, scenario);
            rows.push(json!({"scenario":scenario,"original":a,"rebuilt":b}));
            assert_eq!(a, b, "{name} {scenario}");
            if *scenario == "normal" {
                assert!(a.get("ok").is_some(), "Must execute success");
            }
            if name == "map_unchanged" {
                let expected = if *scenario == "normal" { true } else { false };
                assert_eq!(
                    a,
                    json!({"ok":if expected{serde_json::json!({"bool":true})}else{serde_json::json!({"bool":false})}})
                );
            }
            if name == "map_read" && ["missing", "wrong-key"].contains(scenario) {
                assert_eq!(a, json!({"error":"Error(Object, MissingValue)"}));
            }
            if name == "map_field"
                && ["missing", "extra", "wrong-key", "wrong-map"].contains(scenario)
            {
                assert!(a.get("error").is_some());
            }
        }
        let folder = if ["map_read", "map_unchanged"].contains(&name) {
            "map_lookup"
        } else {
            name
        };
        std::fs::write(
            root().join(folder).join(format!("host-{name}.json")),
            serde_json::to_string_pretty(&rows).unwrap(),
        )
        .unwrap();
    }
}

fn metadata(prefix: &str, rebuilt: bool, scenario: &str) -> Value {
    use super::sdk_complete::sc;
    use soroban_sdk::{testutils::storage::Instance as _, String as StellarString};
    let programs = root().parent().unwrap().join("top100/programs");
    let folders = std::fs::read_dir(&programs)
        .unwrap()
        .map(|v| v.unwrap().path())
        .filter(|p| p.file_name().unwrap().to_string_lossy().starts_with(prefix))
        .collect::<std::vec::Vec<_>>();
    assert_eq!(folders.len(), 1);
    let wasm = std::fs::read(folders[0].join(if rebuilt {
        "sdk/rebuilt.wasm"
    } else {
        "original.wasm"
    }))
    .unwrap();
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    env.mock_all_auths();
    let creator = Address::generate(&env);
    let owner = Address::generate(&env);
    let code = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
    env.cost_estimate().budget().reset_default();
    let deployer = env.deployer().with_address(creator, [0; 32]);
    let executable = soroban_sdk::ContractExecutable::Wasm(code);
    let name = StellarString::from_str(&env, "Local token");
    let ticker = StellarString::from_str(&env, "TST");
    let id = if prefix == "83bf0a7f" {
        deployer.deploy_contract(executable, (owner, name.clone(), ticker.clone(), 7u32))
    } else {
        deployer.deploy_contract(executable, ())
    };
    let decimal = if prefix == "d735c339" {
        "decimal"
    } else {
        "decimals"
    };
    if scenario != "normal" || prefix == "d735c339" {
        env.as_contract(&id, || {
            let key = Symbol::new(&env, "METADATA");
            if scenario == "absent" {
                env.storage().instance().remove(&key);
                return;
            }
            if scenario == "wrong-map" {
                env.storage().instance().set(&key, &true);
                return;
            }
            let mut record = Map::<Val, Val>::new(&env);
            record.set(
                Symbol::new(&env, decimal).into_val(&env),
                if scenario == "wrong-value" {
                    false.into_val(&env)
                } else {
                    7u32.into_val(&env)
                },
            );
            if scenario != "missing" {
                record.set(
                    Symbol::new(&env, "name").into_val(&env),
                    name.clone().into_val(&env),
                );
            }
            record.set(
                Symbol::new(&env, "symbol").into_val(&env),
                ticker.clone().into_val(&env),
            );
            if scenario == "extra" {
                record.set(
                    Symbol::new(&env, "extra").into_val(&env),
                    0u32.into_val(&env),
                );
            }
            if scenario == "wrong-key" {
                record.remove_unchecked(Symbol::new(&env, "name").into_val(&env));
                record.set(5u32.into_val(&env), name.clone().into_val(&env));
            }
            env.storage().instance().set(&key, &record);
        });
    }
    let mut rows = std::vec![];
    for method in ["name", "symbol", "decimals"] {
        let result = invoke(&env, &id, method, Vec::new(&env));
        if scenario == "normal" {
            let expected = match method {
                "name" => sc(&env, name.clone().into_val(&env)),
                "symbol" => sc(&env, ticker.clone().into_val(&env)),
                _ => sc(&env, 7u32.into_val(&env)),
            };
            assert_eq!(result, json!({"ok":expected}));
        } else {
            assert!(
                result.get("error").is_some(),
                "Malformed metadata must fail"
            );
        }
        let state = env.as_contract(&id, || {
            sc(&env, env.storage().instance().all().into_val(&env))
        });
        rows.push(json!({"method":method,"result":result,"state":state}));
    }
    Value::Array(rows)
}
#[test]
fn newly_recovered_production_token_metadata_matches_malformed_state_errors() {
    for prefix in ["d735c339", "83bf0a7f"] {
        let mut rows = std::vec![];
        for scenario in [
            "normal",
            "absent",
            "wrong-map",
            "missing",
            "extra",
            "wrong-key",
            "wrong-value",
        ] {
            let original = metadata(prefix, false, scenario);
            let rebuilt = metadata(prefix, true, scenario);
            rows.push(json!({"scenario":scenario,"original":original,"rebuilt":rebuilt}));
            assert_eq!(original, rebuilt, "{prefix} {scenario}");
        }
        let output = root().parent().unwrap().join("production-maps");
        std::fs::create_dir_all(&output).unwrap();
        std::fs::write(
            output.join(format!("{prefix}.json")),
            serde_json::to_string_pretty(&rows).unwrap(),
        )
        .unwrap();
    }
}

#[test]
fn current_map_engine_preserves_all_previously_verified_sdk_patterns() {
    super::sdk_complete::compare_prior_in("sdk-maps-2026-11-10");
    super::sdk_complete::compare_decode_in("sdk-maps-2026-11-10");
}
