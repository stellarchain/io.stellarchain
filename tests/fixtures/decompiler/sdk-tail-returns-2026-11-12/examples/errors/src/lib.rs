// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Env, contract, contracterror, contractimpl, symbol_short};

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum Error {
    LimitReached = 1,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    // Deployed interface docs (unverified author text):
    // | Increment increments an internal counter, and returns the value. Errors
    // | if the value is attempted to be incremented past 5.
    pub fn increment(env: Env) -> Result<u32, Error> {
        let counter: u32 = env
            .storage()
            .instance()
            .get::<_, u32>(&symbol_short!("COUNTER"))
            .unwrap_or(0u32);
        if counter == u32::MAX {
            panic!();
        }
        if counter >= 5u32 {
            Err(Error::LimitReached)
        } else {
            env.storage().instance().set(
                &symbol_short!("COUNTER"),
                &((counter as i64).wrapping_add(1i64) as u32),
            );
            Ok(((counter as i64).wrapping_add(1i64) as u32))
        }
    }
}
