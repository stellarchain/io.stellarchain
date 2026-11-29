//! Production object-getter matrix. Uploaded original/rebuilt WASM executes in
//! the official local host; no network and no replacement target implementation.
use super::sdk_artifacts::Top100Builds;
use super::sdk_complete::{invoke, sc};
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{storage::Instance as _, Address as _, EnvTestConfig},
    Address, Bytes, Env, IntoVal, String as SdkString, Symbol, Val, Vec,
};
use std::collections::{BTreeMap, BTreeSet};
fn root() -> std::path::PathBuf {
    std::env::var_os("STELLAR_SDK_GETTER_ROOT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../docs/decompilation-roundtrip/sdk-typed-getters-2026-11-12")
        })
}
fn run(case: &Value, scenario: &str, wasm: &[u8]) -> Value {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    env.mock_all_auths_allowing_non_root_auth();
    let id = Address::generate(&env);
    let contract_address = Address::generate(&env);
    let account_address = Address::from_str(
        &env,
        "GAVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCUPVC",
    );
    let next = Address::generate(&env);
    env.cost_estimate().budget().reset_default();
    let hash = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, wasm));
    env.cost_estimate().budget().reset_default();
    // Seed an existing instance, rather than guessing constructor arguments.
    // This mirrors SDK testutils' ledger-entry setup, without calling a constructor.
    // The target method itself always runs the uploaded WASM in the official host.
    use soroban_sdk::xdr;
    let contract: xdr::ScAddress = (&id).into();
    let data_key = xdr::ScVal::LedgerKeyContractInstance;
    let ledger_key = xdr::LedgerKey::ContractData(xdr::LedgerKeyContractData {
        contract: contract.clone(),
        key: data_key.clone(),
        durability: xdr::ContractDataDurability::Persistent,
    });
    let entry = xdr::LedgerEntry {
        ext: xdr::LedgerEntryExt::V0,
        last_modified_ledger_seq: 0,
        data: xdr::LedgerEntryData::ContractData(xdr::ContractDataEntry {
            contract,
            key: data_key,
            val: xdr::ScVal::ContractInstance(xdr::ScContractInstance {
                executable: xdr::ContractExecutable::Wasm(xdr::Hash(hash.to_array())),
                storage: None,
            }),
            durability: xdr::ContractDataDurability::Persistent,
            ext: xdr::ExtensionPoint::V0,
        }),
    };
    env.host()
        .add_ledger_entry(
            &std::rc::Rc::new(ledger_key),
            &std::rc::Rc::new(entry),
            Some(env.ledger().sequence() + 1),
        )
        .unwrap();
    let name = Symbol::new(&env, case["key"].as_str().unwrap());
    let key: Val = if case["shape"] == "symbol" {
        name.into_val(&env)
    } else {
        (name,).into_val(&env)
    };
    let stored_address = if scenario == "account-address" {
        account_address.clone()
    } else {
        contract_address.clone()
    };
    let value: Val = match scenario {
        "u32" => 7u32.into_val(&env),
        "bool" => true.into_val(&env),
        "string" => SdkString::from_str(&env, "not-an-address").into_val(&env),
        "big-integer" => (1i128 << 100).into_val(&env),
        "symbol" => Symbol::new(&env, "wrong").into_val(&env),
        "vector" => Vec::<Val>::new(&env).into_val(&env),
        "bytes-empty" => Bytes::new(&env).into_val(&env),
        "bytes-32" => Bytes::from_slice(&env, &[42; 32]).into_val(&env),
        "bytes-64" => Bytes::from_slice(&env, &[42; 64]).into_val(&env),
        _ => stored_address.into_val(&env),
    };
    env.as_contract(&id, || {
        env.storage().instance().remove(&key);
        if scenario != "missing" {
            env.storage().instance().set(&key, &value);
        }
    });
    if scenario == "denied" {
        env.set_auths(&[]);
    }
    let args = case["arguments"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| match a.as_str().unwrap() {
            "stored-address" => stored_address.into_val(&env),
            "next-address" => next.into_val(&env),
            _ => panic!("Unsupported plan argument"),
        })
        .collect::<std::vec::Vec<Val>>();
    let before=env.as_contract(&id,||json!({"data":sc(&env,env.storage().instance().all().into_val(&env)),"ttl":env.storage().instance().get_ttl()}));
    let auth_start = env.to_snapshot().auth.0.len();
    let result = invoke(
        &env,
        &id,
        case["method"].as_str().unwrap(),
        Vec::from_slice(&env, &args),
    );
    let state=env.as_contract(&id,||json!({"data":sc(&env,env.storage().instance().all().into_val(&env)),"ttl":env.storage().instance().get_ttl()}));
    if result.get("error").is_some() {
        assert_eq!(
            before, state,
            "Failed getter/write must roll back storage and TTL"
        );
    }
    let valid = match case["type"].as_str().unwrap() {
        "Bytes" => scenario.starts_with("bytes-"),
        _ => scenario == "contract-address" || scenario == "account-address",
    };
    if valid {
        let expected = if case["type"] == "Void" {
            ().into_val(&env)
        } else {
            value
        };
        assert_eq!(
            result,
            json!({"ok":sc(&env,expected)}),
            "A populated valid slot must execute successfully: {} / {scenario}",
            case["method"]
        );
    } else if !["missing", "denied"].contains(&scenario) {
        assert!(result.get("error").is_some(), "Wrong stored type must fail");
    }
    if scenario == "denied" {
        assert!(
            result.get("error").is_some(),
            "Denied authorization must fail"
        );
    }
    let snapshot = env.to_snapshot();
    json!({"result":result,"state":state,"auth":snapshot.auth.0.into_iter().skip(auth_start).collect::<std::vec::Vec<_>>(),"events":snapshot.events.0.into_iter().filter(|e|e.event.type_==soroban_sdk::xdr::ContractEventType::Contract).collect::<std::vec::Vec<_>>()})
}
#[test]
fn every_changed_object_program_preserves_seeded_storage_types_errors_auth_and_rollback() {
    let root = root();
    let plan: Value =
        serde_json::from_slice(&std::fs::read(root.join("getter-cases.json")).unwrap()).unwrap();
    let cases = plan["cases"].as_array().unwrap();
    // A later pass may replay this same reviewed method plan against its new
    // artifacts. Keep the plan's original coverage gate explicit and separate.
    let comparison_file = plan["comparisonFile"].as_str().unwrap_or("comparison.json");
    assert!(["comparison.json", "getter-comparison.json"].contains(&comparison_file));
    let comparison: Value =
        serde_json::from_slice(&std::fs::read(root.join(comparison_file)).unwrap()).unwrap();
    let planned: BTreeSet<_> = cases.iter().map(|c| c["hash"].as_str().unwrap()).collect();
    let changed: BTreeSet<_> = comparison["changedSdkBinaries"]
        .as_array()
        .unwrap()
        .iter()
        .map(|h| h.as_str().unwrap())
        .collect();
    assert!(
        !changed.is_empty(),
        "A changed-program matrix must not be empty"
    );
    assert_eq!(
        planned, changed,
        "Every changed binary needs an execution case"
    );
    let builds = Top100Builds::read(&root);
    let pairs: BTreeMap<_, _> = planned
        .into_iter()
        .map(|hash| (hash, builds.pair(hash)))
        .collect();
    let mut rows = std::vec![];
    for case in cases {
        let pair = &pairs[case["hash"].as_str().unwrap()];
        for scenario in [
            "missing",
            "u32",
            "bool",
            "string",
            "big-integer",
            "symbol",
            "vector",
            "contract-address",
            "account-address",
            "bytes-empty",
            "bytes-32",
            "bytes-64",
            "denied",
        ] {
            if scenario == "denied" && case["requiresAuth"] != true {
                continue;
            }
            let original = run(case, scenario, pair.bytes(false));
            let rebuilt = run(case, scenario, pair.bytes(true));
            rows.push(
                json!({"case":case,"scenario":scenario,"original":original,"rebuilt":rebuilt}),
            );
            if original != rebuilt {
                std::fs::write(
                    root.join("object-getter-host.json"),
                    serde_json::to_string_pretty(&rows).unwrap(),
                )
                .unwrap();
            }
            assert_eq!(
                original, rebuilt,
                "{} / {} / {scenario}",
                case["hash"], case["method"]
            );
        }
    }
    std::fs::write(
        root.join("object-getter-host.json"),
        serde_json::to_string_pretty(&rows).unwrap(),
    )
    .unwrap();
}
