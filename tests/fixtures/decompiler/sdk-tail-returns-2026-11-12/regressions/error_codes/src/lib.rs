// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, Error, contract, contracterror, contractimpl};

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum AccessError {
    Zero = 0,
    Denied = 7,
    Maximum = 4_294_967_295,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn reject_zero(env: Env) {
        env.panic_with_error(AccessError::Zero)
    }

    pub fn reject_named(env: Env) {
        env.panic_with_error(AccessError::Denied)
    }

    pub fn reject_ambiguous(env: Env) {
        env.panic_with_error(Error::from_contract_error(8u32))
    }

    pub fn reject_unknown(env: Env) {
        env.panic_with_error(Error::from_contract_error(9u32))
    }

    pub fn reject_maximum(env: Env) {
        env.panic_with_error(AccessError::Maximum)
    }
}
