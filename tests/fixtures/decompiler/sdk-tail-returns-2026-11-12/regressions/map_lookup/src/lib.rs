// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, IntoVal, Map, Val, contract, contractimpl};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn map_lookup(env: Env, record: Map<Val, Val>, key: Val) -> Val {
        let record_2: Map<Val, Val> = {
            let mut updated = record.clone();
            updated.set(key.into_val(&env), 0u32.into_val(&env));
            updated
        };
        let _: bool = record.contains_key(key.into_val(&env));
        let field: Val = record_2.get_unchecked(key.into_val(&env));
        field
    }

    pub fn map_read(env: Env, record: Map<Val, Val>, key: Val) -> Val {
        let field: Val = record.get_unchecked(key.into_val(&env));
        field
    }

    pub fn map_unchanged(env: Env, record: Map<Val, Val>, key: Val) -> bool {
        let _: Map<Val, Val> = {
            let mut updated = record.clone();
            updated.set(key.into_val(&env), 0u32.into_val(&env));
            updated
        };
        let contains: bool = record.contains_key(key.into_val(&env));
        contains
    }
}
