// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::token::TokenClient;
use soroban_sdk::{
    Address, Env, IntoVal, contract, contracterror, contractimpl, symbol_short,
};

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum Error {
    GuardFailed = 1,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    // Deployed interface docs (unverified author text):
    // | Swap on `pool` only if the classic leg already delivered.
    // |
    // | * `user` — the inventory account; must authorize (tx source).
    // | * `expect_asset` — SAC of the asset the classic leg should have delivered.
    // | * `expect_min_balance` — guard: balance(user, expect_asset) >= this.
    // | * `pool` — Aquarius pool.
    // | * `token_in` — asset the swap spends (the pool pulls it from `user`;
    // | not used in the call itself, kept in the ABI so the invocation args
    // | carry everything an offline auth builder needs).
    // | * `in_idx`/`out_idx` — token indices in the pool.
    // | * `in_amount`/`out_min` — swap amount / min out (the pool enforces out_min).
    // |
    // | Returns the pool swap's amount out.
    pub fn swap_if(
        env: Env,
        user: Address,
        expect_asset: Address,
        expect_min_balance: i128,
        pool: Address,
        token_in: Address,
        in_idx: u32,
        out_idx: u32,
        in_amount: u128,
        out_min: u128,
    ) -> u128 {
        user.require_auth();
        let token_client = TokenClient::new(&env, &expect_asset);
        let balance: i128 = token_client.balance(&user);
        if balance < expect_min_balance {
            env.panic_with_error(Error::GuardFailed)
        }
        let swap: u128 = env.invoke_contract(
            &pool,
            &symbol_short!("swap"),
            (&user, in_idx, out_idx, in_amount, out_min).into_val(&env),
        );
        swap
    }
}
