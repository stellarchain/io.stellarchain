// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, contract, contractimpl};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn fresh_predicate(env: Env) -> bool {
        let exists: bool = env.storage().instance().has(&0u32);
        env.storage().instance().set(&0u32, &1u32);
        let exists_2: bool = env.storage().instance().has(&0u32);
        if exists_2 != exists { true } else { false }
    }
}
