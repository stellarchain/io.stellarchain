//! Exact original/rebuilt metadata outcomes, including non-returned fields.
//! Existing instances are seeded; constructor behavior is tested separately.
use super::sdk_artifacts::Top100Builds;
use super::sdk_complete::{invoke, sc};
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{storage::Instance as _, Address as _, EnvTestConfig},
    xdr, Address, Bytes, Env, IntoVal, Map, String as SdkString, Symbol, Val, Vec,
};

const PROGRAMS: [&str; 3] = [
    "ae3409a4090bc087b86b4e9b444d2b8017ccd97b90b069d44d005ab9f8e1468b",
    "d735c3395f59510172cf5cf838823a1389b97cfec6bf24e580e9bd77d2b3e687",
    "83bf0a7fbe1502271f2e14d2a5a46c9cde1aa213be97616bd7c6b102b342692f",
];

fn root() -> std::path::PathBuf {
    std::env::var_os("STELLAR_SDK_RECORD_ROOT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../docs/decompilation-roundtrip/sdk-records-2026-11-12")
        })
}
fn run(prefix: &str, wasm: &[u8], scenario: &str) -> Value {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    let id = Address::generate(&env);
    let hash = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, wasm));
    // The official host executes the uploaded WASM. No native implementation of
    // name/symbol/decimals and no guessed constructor arguments are substituted.
    let contract: xdr::ScAddress = (&id).into();
    let data_key = xdr::ScVal::LedgerKeyContractInstance;
    let key = xdr::LedgerKey::ContractData(xdr::LedgerKeyContractData {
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
            &std::rc::Rc::new(key),
            &std::rc::Rc::new(entry),
            Some(env.ledger().sequence() + 1),
        )
        .unwrap();
    let decimals = if scenario == "zero" {
        0
    } else if scenario == "max-u32" {
        u32::MAX
    } else {
        7
    };
    let name = SdkString::from_str(
        &env,
        if scenario == "empty-strings" {
            ""
        } else if scenario == "unicode" {
            "Stellar · 星 ✨"
        } else {
            "Local token"
        },
    );
    let ticker = SdkString::from_str(
        &env,
        if scenario == "empty-strings" {
            ""
        } else {
            "TST"
        },
    );
    let decimal = if prefix == "83bf0a7f" {
        "decimals"
    } else {
        "decimal"
    };
    let mut metadata = Map::<Val, Val>::new(&env);
    metadata.set(
        Symbol::new(&env, decimal).into_val(&env),
        decimals.into_val(&env),
    );
    metadata.set(
        Symbol::new(&env, "name").into_val(&env),
        name.clone().into_val(&env),
    );
    metadata.set(
        Symbol::new(&env, "symbol").into_val(&env),
        ticker.clone().into_val(&env),
    );
    if let Some(field) = scenario.strip_prefix("missing-") {
        let field = if field == "decimal" { decimal } else { field };
        metadata.remove_unchecked(Symbol::new(&env, field).into_val(&env));
    }
    if scenario == "empty-map" {
        metadata = Map::new(&env);
    }
    if let Some(field) = scenario.strip_prefix("extra-") {
        metadata.set(Symbol::new(&env, field).into_val(&env), true.into_val(&env));
    }
    if scenario == "wrong-key" {
        metadata.remove_unchecked(Symbol::new(&env, "name").into_val(&env));
        metadata.set(9u32.into_val(&env), name.clone().into_val(&env));
    }
    if let Some((field, kind)) = scenario
        .strip_prefix("wrong-")
        .and_then(|s| s.split_once('-'))
    {
        let field = if field == "decimal" { decimal } else { field };
        let value: Val = match kind {
            "bool" => false.into_val(&env),
            "i128" => 7i128.into_val(&env),
            "symbol" => Symbol::new(&env, "TST").into_val(&env),
            "bytes" => Bytes::from_slice(&env, b"TST").into_val(&env),
            "void" => ().into_val(&env),
            "address" => Address::generate(&env).into_val(&env),
            _ => panic!("Unknown fixture type"),
        };
        metadata.set(Symbol::new(&env, field).into_val(&env), value);
    }
    env.as_contract(&id, || {
        let key = Symbol::new(&env, "METADATA");
        match scenario {
            "absent" => (),
            "map-is-bool" => env.storage().instance().set(&key, &true),
            "map-is-vector" => env.storage().instance().set(&key, &Vec::<Val>::new(&env)),
            "map-is-bytes" => env.storage().instance().set(&key, &Bytes::new(&env)),
            _ => env.storage().instance().set(&key, &metadata),
        }
    });
    let mut rows = std::vec![];
    for method in ["name", "symbol", "decimals"] {
        let before = env.as_contract(&id, || json!({"data":sc(&env, env.storage().instance().all().into_val(&env)),"ttl":env.storage().instance().get_ttl()}));
        let result = invoke(&env, &id, method, Vec::new(&env));
        let state = env.as_contract(&id, || json!({"data":sc(&env, env.storage().instance().all().into_val(&env)),"ttl":env.storage().instance().get_ttl()}));
        if ["normal", "zero", "max-u32", "empty-strings", "unicode"].contains(&scenario) {
            let expected = match method {
                "name" => name.clone().into_val(&env),
                "symbol" => ticker.clone().into_val(&env),
                _ => decimals.into_val(&env),
            };
            assert_eq!(
                result,
                json!({"ok":sc(&env, expected)}),
                "{prefix} {method} {scenario}"
            );
        } else {
            assert!(result.get("error").is_some(), "Every malformed field must fail, even if not returned: {prefix} {method} {scenario}");
            assert_eq!(
                before, state,
                "Failed metadata read must roll back state and TTL"
            );
        }
        let snapshot = env.to_snapshot();
        rows.push(json!({"method":method,"result":result,"state":state,"auth":snapshot.auth.0,"events":snapshot.events.0.into_iter().filter(|e|e.event.type_==xdr::ContractEventType::Contract).collect::<std::vec::Vec<_>>()}));
    }
    Value::Array(rows)
}
#[test]
fn inferred_metadata_records_preserve_exact_shape_types_unused_fields_and_errors() {
    let root = root();
    let builds = Top100Builds::read(&root);
    let programs = PROGRAMS.map(|hash| (&hash[..8], builds.pair(hash)));
    let mut rows = std::vec![];
    for (prefix, pair) in programs {
        for scenario in [
            "normal",
            "zero",
            "max-u32",
            "empty-strings",
            "unicode",
            "absent",
            "map-is-bool",
            "map-is-vector",
            "map-is-bytes",
            "extra-aaa",
            "empty-map",
            "missing-decimal",
            "missing-name",
            "missing-symbol",
            "extra-owner",
            "extra-zzz",
            "wrong-key",
            "wrong-decimal-bool",
            "wrong-decimal-i128",
            "wrong-decimal-symbol",
            "wrong-decimal-bytes",
            "wrong-decimal-void",
            "wrong-decimal-address",
            "wrong-name-bool",
            "wrong-name-i128",
            "wrong-name-symbol",
            "wrong-name-bytes",
            "wrong-name-void",
            "wrong-name-address",
            "wrong-symbol-bool",
            "wrong-symbol-i128",
            "wrong-symbol-symbol",
            "wrong-symbol-bytes",
            "wrong-symbol-void",
            "wrong-symbol-address",
        ] {
            let original = run(prefix, pair.bytes(false), scenario);
            let rebuilt = run(prefix, pair.bytes(true), scenario);
            assert_eq!(original, rebuilt, "{prefix} {scenario}");
            rows.push(
                json!({"program":prefix,"scenario":scenario,"original":original,"rebuilt":rebuilt}),
            );
        }
    }
    std::fs::write(
        root.join("metadata-host.json"),
        serde_json::to_string_pretty(&rows).unwrap(),
    )
    .unwrap();
}
