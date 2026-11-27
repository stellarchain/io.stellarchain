// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{
    Address, Env, Symbol, Vec, contract, contracterror, contractimpl, symbol_short,
};

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum AccessControlError {
    RoleNotFound = 101,
    Unauthorized = 102,
    AdminAlreadySet = 103,
    BadRoleUsage = 104,
    AnotherActionActive = 2906,
    NoActionActive = 2907,
    ActionNotReadyYet = 2908,
}

#[repr(u32)]
#[contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum StorageError {
    AlreadyInitialized = 201,
    ValueNotInitialized = 501,
    ValueMissing = 502,
    ValueConversionError = 503,
}

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn version(env: Env) -> u32 {
        220u32
    }

    pub fn get_plane(env: Env) -> Address {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let pool_plane_key = (symbol_short!("PoolPlane"),);
        if !env.storage().instance().has(&pool_plane_key) {
            env.panic_with_error(StorageError::ValueNotInitialized)
        }
        env.storage().instance().get::<_, Address>(&pool_plane_key).unwrap()
    }

    pub fn init_admin(env: Env, account: Address) {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let admin_key = (symbol_short!("Admin"),);
        if env.storage().instance().has(&admin_key) {
            let _: Address = env.storage().instance().get::<_, Address>(&admin_key).unwrap();
            env.panic_with_error(AccessControlError::AdminAlreadySet)
        }
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        if env.storage().instance().has(&admin_key) {
            let _: Address = env.storage().instance().get::<_, Address>(&admin_key).unwrap();
            env.panic_with_error(AccessControlError::BadRoleUsage)
        }
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        env.storage().instance().set(&admin_key, &account);
    }

    pub fn get_liquidity_calculator(env: Env) -> Address {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let liquidity_calculator_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "LiquidityCalculator")],
        );
        if !env.storage().instance().has(&liquidity_calculator_key) {
            env.panic_with_error(StorageError::ValueNotInitialized)
        }
        env.storage().instance().get::<_, Address>(&liquidity_calculator_key).unwrap()
    }

    pub fn get_protocol_fee_fraction(env: Env) -> u32 {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let protocol_fee_fraction_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "ProtocolFeeFraction")],
        );
        env.storage().instance().get::<_, u32>(&protocol_fee_fraction_key).unwrap_or(0u32)
    }

    pub fn get_init_pool_payment_token(env: Env) -> Address {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let init_pool_payment_token_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "InitPoolPaymentToken")],
        );
        if !env.storage().instance().has(&init_pool_payment_token_key) {
            env.panic_with_error(StorageError::ValueNotInitialized)
        }
        env.storage().instance().get::<_, Address>(&init_pool_payment_token_key).unwrap()
    }

    pub fn get_init_pool_payment_address(env: Env) -> Address {
        env.storage().instance().extend_ttl(2_592_000, 3_110_400);
        let init_pools_payments_address_key: Vec<Symbol> = Vec::from_array(
            &env,
            [Symbol::new(&env, "InitPoolsPaymentsAddress")],
        );
        if !env.storage().instance().has(&init_pools_payments_address_key) {
            env.panic_with_error(StorageError::ValueNotInitialized)
        }
        env.storage().instance().get::<_, Address>(&init_pools_payments_address_key).unwrap()
    }
}
