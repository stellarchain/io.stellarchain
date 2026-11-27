// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, TryFromVal, Val, contract, contractimpl};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn void_guard(env: Env, result: Val) {
        if <()>::try_from_val(&env, &result).is_err() {
            panic!();
        }
    }
}
