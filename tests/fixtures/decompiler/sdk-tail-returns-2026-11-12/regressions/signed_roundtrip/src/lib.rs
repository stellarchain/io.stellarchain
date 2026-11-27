// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, contract, contractimpl};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn signed_roundtrip(env: Env, amount: i128) -> i128 {
        amount
    }
}
