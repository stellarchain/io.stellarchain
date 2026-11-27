//! Complete three-entry-point production contract, unchanged SDK rebuild.
//! Companion contracts are scripted local dependencies, never replacement
//! implementations of the target. Exact host errors and effects are compared.
use super::sdk_complete::{invoke, sc};
use serde_json::{json, Value};
use soroban_env_common::Env as _;
use soroban_sdk::{
    contract, contractimpl,
    testutils::{storage::Instance as _, Address as _, EnvTestConfig, Ledger as _},
    Address, Bytes, Env, Error, IntoVal, Symbol, Val, Vec,
};
const HASH: &str = "ef337c6514271b15e9844142d99a3a0be19f3cae3b2b171fb9a3286d958a1800";
fn key(env: &Env, name: &str) -> Symbol {
    Symbol::new(env, name)
}
fn flag(env: &Env, name: &str) -> bool {
    env.storage()
        .instance()
        .get(&key(env, name))
        .unwrap_or(false)
}
fn fail(env: &Env, name: &str) {
    if flag(env, name) {
        env.panic_with_error(Error::from_contract_error(77));
    }
}
#[contract]
struct ScriptedToken;
#[contractimpl]
impl ScriptedToken {
    pub fn balance(env: Env, _user: Address) -> Val {
        fail(&env, "balance_fail");
        if flag(&env, "wrong_balance") {
            return true.into_val(&env);
        }
        let count: u32 = env
            .storage()
            .instance()
            .get(&key(&env, "reads"))
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&key(&env, "reads"), &count.wrapping_add(1));
        let n: i128 = env
            .storage()
            .instance()
            .get(&key(&env, if count == 0 { "before" } else { "after" }))
            .unwrap();
        if flag(&env, "object") {
            return env
                .host()
                .obj_from_i128_pieces((n >> 64) as i64, n as u64)
                .unwrap()
                .into();
        }
        n.into_val(&env)
    }
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) -> Val {
        from.require_auth();
        fail(&env, "transfer_fail");
        env.storage()
            .instance()
            .set(&key(&env, "transfer"), &(from, to, amount));
        if flag(&env, "wrong_transfer") {
            return true.into_val(&env);
        }
        ().into_val(&env)
    }
    pub fn approve(env: Env, from: Address, to: Address, amount: i128, expiration: u32) -> Val {
        from.require_auth();
        fail(&env, "approve_fail");
        env.storage()
            .instance()
            .set(&key(&env, "approve"), &(from, to, amount, expiration));
        if flag(&env, "wrong_approve") {
            return true.into_val(&env);
        }
        ().into_val(&env)
    }
}
#[contract]
struct ScriptedRoute;
#[contractimpl]
impl ScriptedRoute {
    pub fn a(env: Env, b: Val, f: Val) -> Val {
        fail(&env, "setup_fail");
        env.storage().instance().set(&key(&env, "setup"), &(b, f));
        ().into_val(&env)
    }
    pub fn exec_op(env: Env, owner: Address, token: Address, amount: i128, minimum: i128) -> Val {
        fail(&env, "exec_fail");
        env.storage()
            .instance()
            .set(&key(&env, "exec"), &(owner, token, amount, minimum));
        ().into_val(&env)
    }
    pub fn flash_loan(env: Env, recipient: Address, d: Val, e: Val) -> Val {
        fail(&env, "loan_fail");
        env.storage()
            .instance()
            .set(&key(&env, "loan"), &(recipient, d, e));
        ().into_val(&env)
    }
}
#[contract]
struct NumericDriver;
#[contractimpl]
impl NumericDriver {
    pub fn run(env: Env, target: Address, amount: i128) -> Vec<Val> {
        let raw: Val = env
            .host()
            .obj_from_i128_pieces((amount >> 64) as i64, amount as u64)
            .unwrap()
            .into();
        let result: Val = env.invoke_contract(
            &target,
            &key(&env, "signed_roundtrip"),
            Vec::from_array(&env, [raw]),
        );
        Vec::from_array(&env, [result, (result.get_tag() as u32).into_val(&env)])
    }
}
#[contract]
struct AdminDependency;
#[contractimpl]
impl AdminDependency {
    pub fn set_admin(env: Env, new_admin: Address) -> Val {
        if flag(&env, "fail") {
            env.panic_with_error(Error::from_contract_error(77));
        }
        env.storage()
            .instance()
            .set(&key(&env, "admin"), &new_admin);
        if flag(&env, "wrong") {
            true.into_val(&env)
        } else {
            ().into_val(&env)
        }
    }
}
fn root() -> std::path::PathBuf {
    std::env::var_os("STELLAR_SDK_NUMERIC_ROOT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../docs/decompilation-roundtrip/sdk-numeric-2026-11-10")
        })
}
fn output() -> std::path::PathBuf {
    std::env::var_os("STELLAR_SDK_NUMERIC_OUTPUT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(root)
}
fn run(
    rebuilt: bool,
    entry: &str,
    scenario: &str,
    before: i128,
    after: i128,
    amount: i128,
    minimum: i128,
) -> Value {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
        ..Default::default()
    });
    env.mock_all_auths_allowing_non_root_auth();
    env.ledger().with_mut(|l| {
        l.sequence_number = 60000000;
        l.protocol_version = 29;
    });
    let creator = Address::generate(&env);
    let owner = Address::generate(&env);
    let token = env.register(ScriptedToken, ());
    let route = env.register(ScriptedRoute, ());
    let loan = env.register(ScriptedRoute, ());
    let p = root().join("top100/programs").join(HASH);
    let wasm = std::fs::read(if rebuilt {
        std::env::var_os("STELLAR_SDK_NUMERIC_REBUILT")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| p.join("sdk/rebuilt.wasm"))
    } else {
        p.join("original.wasm")
    })
    .unwrap();
    env.cost_estimate().budget().reset_default();
    let hash = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &wasm));
    env.cost_estimate().budget().reset_default();
    let id = env
        .deployer()
        .with_address(creator, [0; 32])
        .deploy_contract(
            soroban_sdk::ContractExecutable::Wasm(hash),
            (owner.clone(),),
        );
    env.as_contract(&id, || {
        if scenario == "missing-owner" {
            env.storage().instance().remove(&0u32);
        }
        if scenario == "wrong-owner" {
            env.storage().instance().set(&0u32, &true);
        }
        let value = env.storage().instance().get::<_, Val>(&0u32);
        let expected: Option<Val> = if scenario == "missing-owner" {
            None
        } else if scenario == "wrong-owner" {
            Some(true.into_val(&env))
        } else {
            Some(owner.clone().into_val(&env))
        };
        assert_eq!(value.map(|v| sc(&env, v)), expected.map(|v| sc(&env, v)));
    });
    for c in [&token, &route, &loan] {
        env.as_contract(c, || {
            for (name, value) in [("before", before), ("after", after)] {
                env.storage().instance().set(&key(&env, name), &value);
            }
            for name in [
                "balance_fail",
                "wrong_balance",
                "transfer_fail",
                "wrong_transfer",
                "approve_fail",
                "wrong_approve",
                "setup_fail",
                "exec_fail",
                "loan_fail",
                "object",
            ] {
                env.storage()
                    .instance()
                    .set(&key(&env, name), &(scenario == name));
            }
        });
    }
    let entities = [id.clone(), token.clone(), route.clone(), loan.clone()];
    let storage = || {
        entities
            .iter()
            .map(|c| {
                env.as_contract(c, || {
                    sc(&env, env.storage().instance().all().into_val(&env))
                })
            })
            .collect::<std::vec::Vec<_>>()
    };
    let initial = storage();
    let mut args: Vec<Val> = if entry == "s" {
        (route.clone(), 42u32, token.clone(), amount, minimum, true).into_val(&env)
    } else {
        (
            route.clone(),
            42u32,
            loan.clone(),
            5u32,
            true,
            token.clone(),
            minimum,
            9u32,
        )
            .into_val(&env)
    };
    if let Some(n) = scenario
        .strip_prefix("invalid-")
        .and_then(|s| s.parse::<u32>().ok())
    {
        args.set(n, false.into_val(&env));
    }
    let auth_start = env.to_snapshot().auth.0.len();
    if scenario == "denied" {
        env.set_auths(&[]);
    } else {
        env.mock_all_auths_allowing_non_root_auth();
    }
    let result = invoke(&env, &id, entry, args);
    let snapshot = env.to_snapshot();
    let final_state = storage();
    if result.get("error").is_some() {
        assert_eq!(
            initial, final_state,
            "{entry}/{scenario}: roll back every target/dependency write"
        );
    }
    if scenario == "normal" {
        assert_eq!(
            result,
            json!({"ok":sc(&env,if entry=="s"{after.checked_sub(before).unwrap()}else{before}.into_val(&env))})
        );
    }
    if entry == "s" && scenario == "normal" {
        assert!(!snapshot
            .auth
            .0
            .iter()
            .skip(auth_start)
            .collect::<std::vec::Vec<_>>()
            .is_empty());
    }
    json!({"result":result,"state":final_state,"auth":snapshot.auth.0.into_iter().skip(auth_start).collect::<std::vec::Vec<_>>(),"events":snapshot.events.0.into_iter().filter(|e|e.event.type_==soroban_sdk::xdr::ContractEventType::Contract).collect::<std::vec::Vec<_>>()})
}
#[test]
fn complete_second_production_contract_preserves_auth_arithmetic_calls_and_rollback() {
    let mut cases = std::vec![];
    for entry in ["a", "s"] {
        for scenario in [
            "normal",
            "object",
            "denied",
            "missing-owner",
            "wrong-owner",
            "balance_fail",
            "wrong_balance",
            "transfer_fail",
            "wrong_transfer",
            "approve_fail",
            "wrong_approve",
            "setup_fail",
            "exec_fail",
            "loan_fail",
        ] {
            cases.push((entry, scenario, 5, 12, 2, 1));
        }
        for (scenario, before, after, amount, minimum) in [
            ("zero", 0, 0, 1, 0),
            ("negative", -1, -1, -1, 0),
            ("invalid-min", 1, 2, 1, -1),
            ("small-max", (1 << 55) - 1, 1 << 55, 1, 1),
            ("small-min", -(1 << 55), 0, 1, 0),
            ("signed-max", i128::MAX, i128::MAX, 1, 0),
            ("sum-overflow", i128::MAX, i128::MAX, 1, 1),
            ("difference-overflow", i128::MIN, i128::MAX, 1, 0),
            ("signed-min", i128::MIN, i128::MIN, 1, 0),
            ("limb-carry", u64::MAX as i128, 1i128 << 64, 1, 1),
            ("below", 5, 4, 1, 1),
            ("amount-zero", 1, 2, 0, 0),
        ] {
            cases.push((entry, scenario, before, after, amount, minimum));
        }
    }
    for scenario in ["invalid-0", "invalid-2", "invalid-3", "invalid-4"] {
        cases.push(("s", scenario, 5, 12, 2, 1));
    }
    for scenario in ["invalid-0", "invalid-2", "invalid-5", "invalid-6"] {
        cases.push(("a", scenario, 5, 12, 2, 1));
    }
    let mut rows = std::vec![];
    for (entry, scenario, before, after, amount, minimum) in cases {
        let original = run(false, entry, scenario, before, after, amount, minimum);
        let rebuilt = run(true, entry, scenario, before, after, amount, minimum);
        rows.push(json!({"entry":entry,"scenario":scenario,"before":before.to_string(),"after":after.to_string(),"amount":amount.to_string(),"minimum":minimum.to_string(),"original":original,"rebuilt":rebuilt}));
        std::fs::write(
            output().join("complete-numeric-host.json"),
            serde_json::to_string_pretty(&rows).unwrap(),
        )
        .unwrap();
        assert_eq!(original, rebuilt, "{entry} {scenario}");
    }
}

#[test]
fn numeric_boundary_and_branch_regressions_execute_unchanged_sdk() {
    let mut results = std::vec![];
    for name in [
        "signed_roundtrip",
        "void_guard",
        "repeated",
        "fresh_predicate",
    ] {
        let mut versions = std::vec![];
        for rebuilt in [false, true] {
            let env = Env::new_with_config(EnvTestConfig {
                capture_snapshot_at_drop: false,
                ..Default::default()
            });
            let bytes = std::fs::read(root().join("regressions").join(name).join(if rebuilt {
                "rebuilt.wasm"
            } else {
                "original.wasm"
            }))
            .unwrap();
            let id = env.register(bytes.as_slice(), ());
            let driver = env.register(NumericDriver, ());
            let mut rows = std::vec![];
            if name == "signed_roundtrip" {
                for n in [
                    i128::MIN,
                    i128::MIN + 1,
                    -(1i128 << 64),
                    -(1i128 << 55) - 1,
                    -(1i128 << 55),
                    -1,
                    0,
                    1,
                    (1i128 << 55) - 1,
                    1i128 << 55,
                    (1i128 << 64) - 1,
                    1i128 << 64,
                    i128::MAX - 1,
                    i128::MAX,
                ] {
                    let regular =
                        invoke(&env, &id, name, Vec::from_array(&env, [n.into_val(&env)]));
                    assert_eq!(regular, json!({"ok":sc(&env,n.into_val(&env))}));
                    rows.push(regular);
                    let object = invoke(&env, &driver, "run", (id.clone(), n).into_val(&env));
                    assert!(object.get("ok").is_some());
                    rows.push(object);
                }
                let bad = invoke(
                    &env,
                    &id,
                    name,
                    Vec::from_array(&env, [false.into_val(&env)]),
                );
                assert!(bad.get("error").is_some());
                rows.push(bad);
            } else if name == "void_guard" {
                for v in [().into_val(&env), false.into_val(&env), 0u32.into_val(&env)] {
                    rows.push(invoke(&env, &id, name, Vec::from_array(&env, [v])));
                }
                assert!(rows[0].get("ok").is_some());
                assert!(rows[1].get("error").is_some());
                assert!(rows[2].get("error").is_some());
            } else if name == "repeated" {
                for n in [0u32, 7, 8, u32::MAX] {
                    let result = invoke(&env, &id, name, Vec::from_array(&env, [n.into_val(&env)]));
                    assert_eq!(
                        result,
                        json!({"ok":sc(&env,(if n>7{2u32}else{1u32}).into_val(&env))})
                    );
                    rows.push(result);
                }
            } else {
                for expected in [true, false] {
                    let result = invoke(&env, &id, name, Vec::new(&env));
                    assert_eq!(result, json!({"ok":sc(&env,expected.into_val(&env))}));
                    rows.push(result);
                }
            }
            versions.push(rows);
        }
        assert_eq!(versions[0], versions[1], "{name}");
        results.push(json!({"name":name,"original":versions[0],"rebuilt":versions[1]}));
    }
    std::fs::write(
        output().join("numeric-boundary-host.json"),
        serde_json::to_string_pretty(&results).unwrap(),
    )
    .unwrap();
}

#[test]
fn current_numeric_engine_preserves_all_prior_sdk_patterns() {
    let root = root();
    let evidence = root.to_str().unwrap();
    super::sdk_complete::compare_prior_in(evidence);
    super::sdk_complete::compare_decode_in(evidence);
}

#[test]
fn readable_router_validation_keeps_the_wrong_admin_type_failure() {
    super::sdk_improvements_real::compare_in(
        root().to_str().unwrap(),
        "router",
        "c99539b023df",
        &["wrong-admin"],
    );
}

#[test]
fn single_argument_admin_transfer_preserves_auth_values_and_void_failures() {
    let hash = "5f26c824d48b1e6bd55bc790fd3e3d1c96b41f6233a7814f3e76313fae080d5b";
    let mut rows = std::vec![];
    for scenario in [
        "normal",
        "denied",
        "missing",
        "wrong-admin",
        "dep-fail",
        "wrong-return",
        "invalid-sac",
        "invalid-new-admin",
    ] {
        let mut versions = std::vec![];
        for rebuilt in [false, true] {
            let env = Env::new_with_config(EnvTestConfig {
                capture_snapshot_at_drop: false,
                ..Default::default()
            });
            env.mock_all_auths_allowing_non_root_auth();
            let creator = Address::generate(&env);
            let admin = Address::generate(&env);
            let new_admin = Address::generate(&env);
            let dependency = env.register(AdminDependency, ());
            let bytes = std::fs::read(root().join("top100/programs").join(hash).join(if rebuilt {
                "sdk/rebuilt.wasm"
            } else {
                "original.wasm"
            }))
            .unwrap();
            env.cost_estimate().budget().reset_default();
            let code = env
                .deployer()
                .upload_contract_wasm(Bytes::from_slice(&env, &bytes));
            env.cost_estimate().budget().reset_default();
            let target = env
                .deployer()
                .with_address(creator, [0; 32])
                .deploy_contract(
                    soroban_sdk::ContractExecutable::Wasm(code),
                    (admin.clone(),),
                );
            env.as_contract(&target, || {
                let k = (key(&env, "Admin"),);
                if scenario == "missing" {
                    env.storage().instance().remove(&k);
                }
                if scenario == "wrong-admin" {
                    env.storage().instance().set(&k, &7u32);
                }
            });
            env.as_contract(&dependency, || {
                env.storage()
                    .instance()
                    .set(&key(&env, "fail"), &(scenario == "dep-fail"));
                env.storage()
                    .instance()
                    .set(&key(&env, "wrong"), &(scenario == "wrong-return"));
            });
            let storage = || {
                [target.clone(), dependency.clone()]
                    .iter()
                    .map(|a| {
                        env.as_contract(a, || {
                            sc(&env, env.storage().instance().all().into_val(&env))
                        })
                    })
                    .collect::<std::vec::Vec<_>>()
            };
            let before = storage();
            let auth_start = env.to_snapshot().auth.0.len();
            if scenario == "denied" {
                env.set_auths(&[]);
            } else {
                env.mock_all_auths_allowing_non_root_auth();
            }
            let mut args: Vec<Val> = (dependency.clone(), new_admin.clone()).into_val(&env);
            if scenario == "invalid-sac" {
                args.set(0, false.into_val(&env));
            }
            if scenario == "invalid-new-admin" {
                args.set(1, false.into_val(&env));
            }
            let result = invoke(&env, &target, "transfer_sac_admin", args);
            let state = storage();
            let snapshot = env.to_snapshot();
            if scenario == "normal" {
                assert_eq!(result, json!({"ok":sc(&env,().into_val(&env))}));
                assert!(snapshot.auth.0.len() > auth_start);
                env.as_contract(&dependency, || {
                    assert_eq!(
                        env.storage()
                            .instance()
                            .get::<_, Address>(&key(&env, "admin")),
                        Some(new_admin.clone())
                    );
                });
            } else {
                assert!(result.get("error").is_some(), "{scenario}");
                assert_eq!(
                    before, state,
                    "Failed admin transfer rolls back dependency state"
                );
            }
            versions.push(json!({"result":result,"state":state,"auth":snapshot.auth.0.into_iter().skip(auth_start).collect::<std::vec::Vec<_>>() }));
        }
        assert_eq!(versions[0], versions[1], "{scenario}");
        rows.push(json!({"scenario":scenario,"original":versions[0],"rebuilt":versions[1]}));
    }
    std::fs::write(
        root().join("admin-transfer-host.json"),
        serde_json::to_string_pretty(&rows).unwrap(),
    )
    .unwrap();
}
