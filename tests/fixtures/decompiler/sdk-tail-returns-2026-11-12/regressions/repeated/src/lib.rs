// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, contract, contractimpl};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn repeated(env: Env, value: u32) -> u32 {
        if value > 7u32 { 2u32 } else { 1u32 }
    }
}
