// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::token::TokenClient;
use soroban_sdk::{
    Address, Env, IntoVal, MuxedAddress, Symbol, Val, contract, contracterror,
    contractimpl, symbol_short,
};

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum Error {
    Unprofitable = 1,
    BadArgs = 2,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn a(
        env: Env,
        a: Address,
        b: Val,
        c: Address,
        d: Val,
        e: Val,
        f: Address,
        g: i128,
        h: Val,
    ) -> i128 {
        let contract_address: Address = env.current_contract_address();
        let _: Val = env.invoke_contract(&a, &symbol_short!("a"), (b, h).into_val(&env));
        let ledger_sequence: u32 = env.ledger().sequence();
        if ledger_sequence > 4_294_967_294u32 {
            panic!();
        }
        let token_client = TokenClient::new(&env, &f);
        token_client.approve(
            &contract_address,
            &c,
            &i128::MAX,
            &ledger_sequence.wrapping_add(1u32),
        );
        let _: Val = env.invoke_contract(
            &c,
            &Symbol::new(&env, "flash_loan"),
            (&contract_address, d, e).into_val(&env),
        );
        let balance: i128 = token_client.balance(&contract_address);
        if balance < g {
            env.panic_with_error(Error::Unprofitable)
        }
        if balance > 0i128 {
            if !env.storage().instance().has(&0u32) {
                panic!()
            }
            let stored: Address = env.storage().instance().get::<_, Address>(&0u32).unwrap();
            token_client.transfer(&contract_address, &MuxedAddress::from(&stored), &balance);
        }
        balance
    }

    pub fn s(env: Env, a: Address, b: Val, c: Address, d: i128, e: i128, f: Val) -> i128 {
        if d <= 0i128 {
            env.panic_with_error(Error::BadArgs)
        }
        if e < 0i128 {
            env.panic_with_error(Error::BadArgs)
        }
        if !env.storage().instance().has(&0u32) {
            panic!()
        }
        let authorizer: Address = env.storage().instance().get::<_, Address>(&0u32).unwrap();
        authorizer.require_auth();
        let token_client = TokenClient::new(&env, &c);
        let balance_before: i128 = token_client.balance(&authorizer);
        let _: Val = env.invoke_contract(&a, &symbol_short!("a"), (b, f).into_val(&env));
        token_client.transfer(&authorizer, &MuxedAddress::from(&a), &d);
        let _: Val = env.invoke_contract(
            &a,
            &symbol_short!("exec_op"),
            (&authorizer, &c, d, 0i128).into_val(&env),
        );
        let balance_after: i128 = token_client.balance(&authorizer);
        if balance_before.checked_add(e).is_none() {
            env.panic_with_error(Error::BadArgs)
        }
        if balance_after < balance_before.wrapping_add(e) {
            env.panic_with_error(Error::Unprofitable)
        }
        balance_after.checked_sub(balance_before).unwrap()
    }

    pub fn __constructor(env: Env, a: Address) {
        env.storage().instance().set(&0u32, &a);
    }
}
