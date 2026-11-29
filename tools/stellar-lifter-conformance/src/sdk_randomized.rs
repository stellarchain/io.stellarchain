//! Seeded differential state machines. Each seed reuses one deployed contract
//! for an entire sequence. Failures retain their seed and shortest failing prefix.
use super::{
    sdk_artifacts::{archived_evidence, pinned_original, top100_program, top100_replay, WasmPair},
    sdk_complete::{invoke, sc, Balance, Driver, Pool},
};
use serde_json::{json, Value};
use soroban_sdk::{
    testutils::{storage::Instance as _, Address as _, EnvTestConfig},
    Address, Bytes, Env, IntoVal, Symbol, Val, Vec,
};
use std::path::PathBuf;
const HASH: &str = "196c8249a203dcdc1fd4e7381472cb37a960adaf6d2f1c7a069b93f3bdea68a2";
const SEEDS: [u64; 8] = [
    0,
    1,
    0x5354454c4c4152,
    0x5eed_cafe,
    u64::MAX,
    0x8000_0000_0000_0000,
    42,
    20261110,
];
struct Random(u64);
impl Random {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e3779b97f4a7c15);
        let mut n = self.0;
        n = (n ^ (n >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        n = (n ^ (n >> 27)).wrapping_mul(0x94d049bb133111eb);
        n ^ (n >> 31)
    }
    fn unsigned(&mut self) -> u128 {
        let bits = ((self.next() as u128) << 64) | self.next() as u128;
        match self.next() % 8 {
            0 => 0,
            1 => 1,
            2 => (1 << 56) - 1,
            3 => 1 << 56,
            4 => u128::MAX,
            _ => bits,
        }
    }
    fn signed(&mut self) -> i128 {
        match self.next() % 8 {
            0 => i128::MIN,
            1 => i128::MAX,
            2 => -1,
            3 => 0,
            4 => (1 << 55) - 1,
            5 => -(1 << 55),
            _ => self.unsigned() as i128,
        }
    }
}
fn evidence() -> PathBuf {
    std::env::var_os("STELLAR_SDK_RANDOMIZED_EVIDENCE")
        .map(PathBuf::from)
        .unwrap_or_else(|| archived_evidence("sdk-maps-2026-11-10"))
}
struct Run {
    env: Env,
    id: Address,
    user: Address,
    balance: Address,
    pool: Address,
    driver: Address,
}
impl Run {
    fn new(wasm: &[u8]) -> Self {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
            ..Default::default()
        });
        env.mock_all_auths_allowing_non_root_auth();
        let creator = Address::generate(&env);
        let user = Address::generate(&env);
        let balance = env.register(Balance, ());
        let pool = env.register(Pool, ());
        let driver = env.register(Driver, ());
        let hash = env
            .deployer()
            .upload_contract_wasm(Bytes::from_slice(&env, wasm));
        env.cost_estimate().budget().reset_default();
        let id = env
            .deployer()
            .with_address(creator, [0; 32])
            .deploy_contract(soroban_sdk::ContractExecutable::Wasm(hash), ());
        assert_ne!(
            id, pool,
            "Target and pool fixtures must have distinct addresses"
        );
        assert_ne!(
            id, balance,
            "Target and balance fixtures must have distinct addresses"
        );
        Self {
            env,
            id,
            user,
            balance,
            pool,
            driver,
        }
    }
    fn storage(&self) -> Value {
        use soroban_sdk::xdr::{ContractDataDurability, LedgerEntryData, ScVal};
        let entries = self.env.host().get_stored_entries().unwrap();
        Value::Array([&self.id,&self.pool].iter().map(|id| {
            let ScVal::Address(address)=sc(&self.env,(*id).into_val(&self.env)) else {unreachable!()};
            let mut persistent=std::vec![];let mut temporary=std::vec![];
            for (_,entry) in &entries {
                let Some((entry,live_until))=entry else {continue};
                let LedgerEntryData::ContractData(data)=&entry.data else {continue};
                if data.contract!=address || matches!(data.key,ScVal::LedgerKeyContractInstance) {continue;}
                let value=json!({"key":data.key,"val":data.val,"liveUntilLedger":live_until});
                match data.durability {ContractDataDurability::Persistent=>persistent.push(value),ContractDataDurability::Temporary=>temporary.push(value)}
            }
            let instance=self.env.as_contract(id,||sc(&self.env,self.env.storage().instance().all().into_val(&self.env)));
            json!({"instance":instance,"persistent":{"map":persistent},"temporary":{"map":temporary}})
        }).collect())
    }
    fn step(&self, n: usize, random: &mut Random) -> Value {
        let env = &self.env;
        let mode = (random.next() % 10) as u32;
        let threshold = random.signed();
        let balance = if mode == 1 {
            threshold.saturating_sub(1)
        } else {
            threshold
        };
        let amount = random.unsigned();
        let output = random.unsigned();
        let minimum = if mode == 5 {
            output.saturating_add(1)
        } else {
            0
        };
        let object = mode == 9;
        let in_idx = random.next() as u32;
        let out_idx = random.next() as u32;
        env.as_contract(&self.balance, || {
            env.storage()
                .instance()
                .set(&Symbol::new(env, "balance"), &balance);
            for (key, value) in [
                ("fail", mode == 3),
                ("wrong", mode == 6),
                ("object", object),
            ] {
                env.storage().instance().set(&Symbol::new(env, key), &value);
            }
        });
        env.as_contract(&self.pool, || {
            env.storage()
                .instance()
                .set(&Symbol::new(env, "output"), &output);
            for (key, value) in [
                ("fail", mode == 4),
                ("wrong", mode == 7),
                ("object", object),
            ] {
                env.storage().instance().set(&Symbol::new(env, key), &value);
            }
        });
        let mut args: Vec<Val> = (
            self.user.clone(),
            self.balance.clone(),
            threshold,
            self.pool.clone(),
            self.balance.clone(),
            in_idx,
            out_idx,
            amount,
            minimum,
        )
            .into_val(env);
        let invalid = if mode == 8 {
            let index = (random.next() % 9) as u32;
            args.set(index, true.into_val(env));
            Some(index)
        } else {
            None
        };
        let before = self.storage();
        let auth_start = env.to_snapshot().auth.0.len();
        if mode == 2 {
            env.set_auths(&[])
        } else {
            env.mock_all_auths_allowing_non_root_auth();
        }
        let result = if object {
            invoke(
                env,
                &self.driver,
                "run",
                (self.id.clone(), args).into_val(env),
            )
        } else {
            invoke(env, &self.id, "swap_if", args)
        };
        let snap = env.to_snapshot();
        let state = self.storage();
        let success =
            balance >= threshold && ![2, 3, 4, 6, 7, 8].contains(&mode) && output >= minimum;
        if success {
            assert_eq!(
                result,
                json!({"ok":sc(env,output.into_val(env))}),
                "step {n} expected success"
            );
            let auth = snap.auth.0.iter().skip(auth_start).count();
            assert!(auth > 0, "User authorization must be present");
        } else {
            assert!(result.get("error").is_some(), "step {n} must fail");
            assert_eq!(
                before, state,
                "step {n}: failure must roll back the entire invocation"
            );
        }
        let events = snap
            .events
            .0
            .into_iter()
            .filter(|e| e.event.type_ == soroban_sdk::xdr::ContractEventType::Contract)
            .collect::<std::vec::Vec<_>>();
        json!({"step":n,"mode":mode,"invalidArgument":invalid,"balance":balance.to_string(),"threshold":threshold.to_string(),"amount":amount.to_string(),"output":output.to_string(),"minimum":minimum.to_string(),"result":result,"state":state,"auth":snap.auth.0.into_iter().skip(auth_start).collect::<std::vec::Vec<_>>(),"events":events})
    }
}
#[test]
fn storage_observations_do_not_mix_entries_from_different_contracts() {
    let root = archived_evidence("sdk-complete-2026-11-07");
    let wasm = pinned_original(&top100_program(&root, HASH), HASH);
    let run = Run::new(&wasm);
    run.env.as_contract(&run.pool, || {
        run.env
            .storage()
            .persistent()
            .set(&Symbol::new(&run.env, "pool_only"), &7u32)
    });
    let state = run.storage();
    assert!(
        state[0]["persistent"]["map"].as_array().unwrap().is_empty(),
        "A pool entry must not be attributed to the target contract"
    );
}

#[test]
fn seeded_stateful_original_and_rebuilt_sequences_match() {
    let root = evidence();
    let program_override = std::env::var_os("STELLAR_SDK_RANDOMIZED_PROGRAM").map(PathBuf::from);
    let rebuilt_override = std::env::var_os("STELLAR_SDK_RANDOMIZED_REBUILT").map(PathBuf::from);
    let default_program = top100_program(&root, HASH);
    let program = program_override.as_deref().unwrap_or(&default_program);
    let default_rebuilt = program.join("sdk/rebuilt.wasm");
    let rebuilt_path = rebuilt_override.as_deref().unwrap_or(&default_rebuilt);
    let pair = if program_override.is_some() {
        WasmPair::read_probe(program, rebuilt_path)
    } else {
        top100_replay(&root, HASH, rebuilt_override.as_deref())
    };
    let output = root.join("randomized");
    std::fs::create_dir_all(&output).unwrap();
    let mut summaries = std::vec![];
    for seed in SEEDS {
        let a = Run::new(pair.bytes(false));
        let b = Run::new(pair.bytes(true));
        let mut ar = Random(seed);
        let mut br = Random(seed);
        let mut rows = std::vec![];
        for step in 0..64 {
            let x = a.step(step, &mut ar);
            let y = b.step(step, &mut br);
            rows.push(json!({"original":x,"rebuilt":y}));
            if x != y {
                std::fs::write(output.join(format!("failure-{seed}.json")),serde_json::to_string_pretty(&json!({"seed":seed.to_string(),"firstFailingStep":step,"replayPrefix":rows})).unwrap()).unwrap();
            }
            assert_eq!(
                x, y,
                "seed {seed}, first failing sequence prefix ends at step {step}"
            );
        }
        let successes = rows
            .iter()
            .filter(|r| r["original"]["result"].get("ok").is_some())
            .count();
        assert!(
            successes > 0 && successes < 64,
            "Each sequence must include actual successes and failures"
        );
        std::fs::write(
            output.join(format!("seed-{seed}.json")),
            serde_json::to_string_pretty(&rows).unwrap(),
        )
        .unwrap();
        summaries.push(json!({"seed":seed.to_string(),"steps":64,"successes":successes,"failures":64-successes}));
    }
    std::fs::write(output.join("summary.json"),serde_json::to_string_pretty(&json!({"algorithm":"SplitMix64 with explicit numeric edge cases","seeds":summaries,"logicalInvocations":512,"hostExecutions":1024,"programDirectory":program,"rebuiltPath":rebuilt_path,"networkWrites":false})).unwrap()).unwrap();
}
