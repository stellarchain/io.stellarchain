//! Uploaded original/rebuilt WASM, local host only. Address predicates use XDR
//! ordering as the oracle; ownership changes assert the complete auth tree.
use super::sdk_complete::{invoke, sc};
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{
        storage::Instance as _, Address as _, AuthorizedFunction, AuthorizedInvocation,
        EnvTestConfig, Events as _,
    },
    Address, Bytes, Env, IntoVal, Symbol, Val, Vec,
};
const OWNER: &str = "cc74acb56fd01ef560b5d443cd58fe11d5acbece0e4001612ebb31020fc92f97";
fn root() -> std::path::PathBuf {
    std::env::var_os("STELLAR_SDK_AUTHORIZATION_ROOT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../docs/decompilation-roundtrip/sdk-authorization-2026-11-12")
        })
}
fn environment() -> Env {
    Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    })
}
fn account(env: &Env) -> Address {
    Address::from_str(
        env,
        "GAVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCUPVC",
    )
}
fn addresses(env: &Env) -> [Address; 4] {
    [
        account(env),
        Address::from_str(
            env,
            "GDL4GWKCDZDD5I624VDZOQNEIRBJG4PXUAKAJCJDGQQBBBWA7RI4DWP5",
        ),
        Address::generate(env),
        Address::generate(env),
    ]
}
fn guard_run(rebuilt: bool) -> std::vec::Vec<Value> {
    let env = environment();
    let wasm = std::fs::read(root().join("regressions/address_guards").join(if rebuilt {
        "rebuilt.wasm"
    } else {
        "original.wasm"
    }))
    .unwrap();
    let id = env.register(wasm.as_slice(), ());
    let addresses = addresses(&env);
    let mut rows = std::vec![];
    for (index, method) in [
        "guard_0", "guard_1", "guard_2", "guard_3", "guard_4", "guard_5",
    ]
    .into_iter()
    .enumerate()
    {
        for (left_index, left) in addresses.iter().enumerate() {
            for (right_index, right) in addresses.iter().enumerate() {
                let ordering = sc(&env, left.into_val(&env)).cmp(&sc(&env, right.into_val(&env)));
                let fails = [
                    ordering.is_eq(),
                    ordering.is_ne(),
                    ordering.is_lt(),
                    ordering.is_le(),
                    ordering.is_gt(),
                    ordering.is_ge(),
                ][index];
                let result = invoke(
                    &env,
                    &id,
                    method,
                    (left.clone(), right.clone()).into_val(&env),
                );
                let expected = if fails {
                    json!({"error":"Error(Contract, #7)"})
                } else {
                    json!({"ok":sc(&env, ().into_val(&env))})
                };
                assert_eq!(
                    result, expected,
                    "{method} {left_index}/{right_index} rebuilt={rebuilt}"
                );
                rows.push(
                    json!({"method":method,"left":left_index,"right":right_index,"result":result}),
                );
            }
        }
        for (case, args) in [
            (
                "left-bool",
                (true.into_val(&env), addresses[0].clone().into_val(&env)),
            ),
            (
                "right-u32",
                (addresses[0].clone().into_val(&env), 7u32.into_val(&env)),
            ),
            (
                "both-bytes",
                (
                    Bytes::new(&env).into_val(&env),
                    Bytes::new(&env).into_val(&env),
                ),
            ),
        ] {
            let result = invoke(
                &env,
                &id,
                method,
                Vec::<Val>::from_array(&env, [args.0, args.1]),
            );
            assert!(
                result.get("error").is_some(),
                "Malformed address input must fail"
            );
            rows.push(json!({"method":method,"case":case,"result":result}));
        }
    }
    rows
}
#[test]
fn six_address_guards_match_original_wasm_for_account_contract_and_invalid_inputs() {
    let original = guard_run(false);
    let rebuilt = guard_run(true);
    assert_eq!(original.len(), 114);
    assert_eq!(original, rebuilt);
    std::fs::write(
        root().join("address-guard-host.json"),
        serde_json::to_vec_pretty(
            &json!({"pairedCases":original.len(),"original":original,"rebuilt":rebuilt}),
        )
        .unwrap(),
    )
    .unwrap();
}
fn owner_run(rebuilt: bool, scenario: &str) -> Value {
    let env = environment();
    let wasm = std::fs::read(root().join("top100/programs").join(OWNER).join(if rebuilt {
        "sdk/rebuilt.wasm"
    } else {
        "original.wasm"
    }))
    .unwrap();
    // This retained contract exports an ordinary `constructor`, not an automatic
    // __constructor. Seed an existing instance; do not guess constructor inputs.
    let id = env.register(wasm.as_slice(), ());
    let initial = account(&env);
    let next = Address::generate(&env);
    let key = (Symbol::new(&env, "Owner"),);
    env.as_contract(&id, || match scenario {
        "missing" => (),
        "wrong-type" => env.storage().instance().set(&key, &7u32),
        _ => env.storage().instance().set(&key, &initial),
    });
    let before = env.as_contract(&id, || {
        sc(&env, env.storage().instance().all().into_val(&env))
    });
    let mut current = initial.clone();
    let mut rows = std::vec![];
    // Exact MockAuth uses contract-only mock identities in this SDK. This
    // sequence includes G and C owners, so record all auths and assert the
    // complete expected tree immediately after every successful invocation.
    if scenario == "success" {
        env.mock_all_auths();
    }
    for target in [next.clone(), initial.clone(), initial.clone()] {
        let args: Vec<Val> = if scenario == "bad-argument" {
            (false,).into_val(&env)
        } else {
            (target.clone(),).into_val(&env)
        };
        let result = invoke(&env, &id, "set_owner", args.clone());
        let auths = env.auths();
        let events = env.events().all();
        if scenario == "success" {
            assert_eq!(result, json!({"ok":sc(&env, ().into_val(&env))}));
            assert_eq!(
                auths,
                std::vec![(
                    current.clone(),
                    AuthorizedInvocation {
                        function: AuthorizedFunction::Contract((
                            id.clone(),
                            Symbol::new(&env, "set_owner"),
                            args
                        )),
                        sub_invocations: std::vec![]
                    }
                )]
            );
            current = target;
        } else {
            assert!(result.get("error").is_some(), "{scenario} must fail");
        }
        assert!(events.events().is_empty());
        let state = env.as_contract(&id, || {
            let data = sc(&env, env.storage().instance().all().into_val(&env));
            if scenario == "success" {
                assert_eq!(
                    env.storage().instance().get::<_, Address>(&key),
                    Some(current.clone())
                );
            }
            data
        });
        if scenario != "success" {
            assert_eq!(before, state, "A rejected change preserves ownership");
        }
        rows.push(json!({"result":result,"state":state,"auths":auths.iter().map(|(a,_)|sc(&env,a.into_val(&env))).collect::<std::vec::Vec<_>>()}));
    }
    json!({"scenario":scenario,"steps":rows})
}
#[test]
fn ownership_rotation_preserves_current_authorization_storage_and_rejection_paths() {
    let mut rows = std::vec![];
    for scenario in [
        "success",
        "missing",
        "wrong-type",
        "no-authorization",
        "bad-argument",
    ] {
        let original = owner_run(false, scenario);
        let rebuilt = owner_run(true, scenario);
        assert_eq!(original, rebuilt, "{scenario}");
        rows.push(original);
    }
    std::fs::write(
        root().join("ownership-host.json"),
        serde_json::to_vec_pretty(&json!({"scenarios":rows,"pairedInvocations":15})).unwrap(),
    )
    .unwrap();
}

fn plane_run(rebuilt: bool, scenario: &str) -> Value {
    let env = environment();
    let hash = "22dff7242d2bc0ea4a4727b4b2cac33b188304d5945740ad24d8a33a5d22741e";
    let wasm = std::fs::read(root().join("top100/programs").join(hash).join(if rebuilt {
        "sdk/rebuilt.wasm"
    } else {
        "original.wasm"
    }))
    .unwrap();
    let id = env.register(wasm.as_slice(), ());
    let account = account(&env);
    let contract = Address::generate(&env);
    let plane = Address::generate(&env);
    let stored = if scenario == "contract-match" || scenario == "different-contract" {
        contract.clone()
    } else {
        account.clone()
    };
    let supplied = if scenario == "contract-match" {
        contract.clone()
    } else if scenario == "different-account" {
        Address::from_str(
            &env,
            "GDL4GWKCDZDD5I624VDZOQNEIRBJG4PXUAKAJCJDGQQBBBWA7RI4DWP5",
        )
    } else {
        account.clone()
    };
    let key = (Symbol::new(&env, "Admin"),);
    env.as_contract(&id, || match scenario {
        "missing" => (),
        "wrong-type" => env.storage().instance().set(&key, &7u32),
        _ => env.storage().instance().set(&key, &stored),
    });
    let snapshot = || {
        env.as_contract(&id, || json!({"data":sc(&env,env.storage().instance().all().into_val(&env)),"ttl":env.storage().instance().get_ttl()}))
    };
    let before = snapshot();
    if scenario != "no-auth" {
        env.mock_all_auths();
    }
    let args = if scenario == "bad-argument" {
        (false, plane.clone()).into_val(&env)
    } else {
        (supplied.clone(), plane.clone()).into_val(&env)
    };
    let result = invoke(&env, &id, "set_pools_plane", args);
    let auths = env.auths();
    let events = env.events().all();
    let after = snapshot();
    if ["account-match", "contract-match"].contains(&scenario) {
        assert_eq!(result, json!({"ok":sc(&env,().into_val(&env))}));
        assert_eq!(
            auths,
            std::vec![(
                supplied.clone(),
                AuthorizedInvocation {
                    function: AuthorizedFunction::Contract((
                        id.clone(),
                        Symbol::new(&env, "set_pools_plane"),
                        (supplied, plane.clone()).into_val(&env)
                    )),
                    sub_invocations: std::vec![]
                }
            )]
        );
        env.as_contract(&id, || {
            assert_eq!(
                env.storage()
                    .instance()
                    .get::<_, Address>(&(Symbol::new(&env, "Plane"),)),
                Some(plane)
            )
        });
    } else {
        assert!(result.get("error").is_some(), "{scenario} must fail");
        assert_eq!(
            before, after,
            "Failed authorization/validation must roll back data and TTL"
        );
        if ["different-account", "different-contract", "missing"].contains(&scenario) {
            assert_eq!(result, json!({"error":"Error(Contract, #102)"}));
        }
    }
    assert!(events.events().is_empty());
    json!({"scenario":scenario,"before":before,"result":result,"after":after,"auths":auths.iter().map(|(a,_)|sc(&env,a.into_val(&env))).collect::<std::vec::Vec<_>>()})
}

#[test]
fn production_admin_guard_preserves_address_identity_auth_errors_and_ttl_rollback() {
    let mut rows = std::vec![];
    for scenario in [
        "account-match",
        "contract-match",
        "different-account",
        "different-contract",
        "missing",
        "wrong-type",
        "no-auth",
        "bad-argument",
    ] {
        let original = plane_run(false, scenario);
        let rebuilt = plane_run(true, scenario);
        assert_eq!(original, rebuilt, "{scenario}");
        rows.push(original);
    }
    std::fs::write(
        root().join("production-admin-host.json"),
        serde_json::to_vec_pretty(&json!({"pairedCases":rows.len(),"cases":rows})).unwrap(),
    )
    .unwrap();
}
