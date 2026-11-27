// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, String, Vec, contract, contractimpl};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn hello(env: Env, to: String) -> Vec<String> {
        let text: String = String::from_str(&env, "Hello");
        let values: Vec<String> = Vec::from_array(&env, [text.clone(), to.clone()]);
        values
    }
}
