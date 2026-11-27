// Reconstructed SDK Rust, not the original source.
#![no_std]
use soroban_sdk::{Address, Env, String, Symbol, contract, contractimpl, symbol_short};

#[contract]
pub struct ReconstructedContract;

#[contractimpl]
impl ReconstructedContract {
    pub fn name(env: Env) -> String {
        let text: String = String::from_str(&env, "Peridot Aquarius LP Vault");
        text
    }

    pub fn symbol(env: Env) -> String {
        let text: String = String::from_str(&env, "pAQLP");
        text
    }

    // Deployed interface docs (unverified author text):
    // | Share balance. Read by `receipt-vault` through a SEP-41 `TokenClient`.
    // |
    // | Renews the holder's TTL on the way past. `Shares(owner)` is persistent
    // | state that is otherwise only bumped on write, so a market that holds a
    // | position without depositing or withdrawing for the entry lifetime would
    // | see its balance archived to zero while `total_shares` still counted it —
    // | and could then never redeem. `receipt-vault` reads this on every
    // | boosted-value refresh, so renewing here keeps live claims alive.
    pub fn balance(env: Env, id: Address) -> i128 {
        let key = (symbol_short!("Shares"), id.clone());
        if env.storage().persistent().has(&key) {
            env.storage().persistent().extend_ttl(&key, 1_000_000u32, 5_000_000u32);
            if env.storage().persistent().has(&key) {
                let decoded: u128 = env.storage().persistent().get::<_, u128>(&key).unwrap();
                if ((decoded >> 64) as i64) < 0i64 {
                    panic!();
                }
                let amount: i128 = ((((decoded >> 64) as i64) as i128) << 64)
                    | ((decoded as i64) as u64 as i128);
                amount
            } else {
                0i128
            }
        } else {
            if env.storage().persistent().has(&key) {
                let decoded: u128 = env.storage().persistent().get::<_, u128>(&key).unwrap();
                if ((decoded >> 64) as i64) < 0i64 {
                    panic!();
                }
                let amount: i128 = ((((decoded >> 64) as i64) as i128) << 64)
                    | ((decoded as i64) as u64 as i128);
                amount
            } else {
                0i128
            }
        }
    }

    pub fn decimals(env: Env) -> u32 {
        7u32
    }

    // Deployed interface docs (unverified author text):
    // | Strategy shares are deliberately non-transferable. Users hold the
    // | bound ReceiptVault's pTokens instead; keeping this selector as a
    // | fail-closed stub preserves ABI compatibility without allowing dust
    // | holders to create unbounded persistent share entries.
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        panic!()
    }

    pub fn get_admin(env: Env) -> Address {
        env.storage().instance().extend_ttl(500_000, 1_000_000);
        let admin_key = (symbol_short!("Admin"),);
        if !env.storage().instance().has(&admin_key) {
            panic!()
        }
        env.storage().instance().get::<_, Address>(&admin_key).unwrap()
    }

    // Deployed interface docs (unverified author text):
    // | Permissionless TTL renewal for a share holder, for keepers that do not
    // | want to pay for a full `balance` read path.
    pub fn bump_shares_ttl(env: Env, owner: Address) {
        let key = (symbol_short!("Shares"), owner.clone());
        if env.storage().persistent().has(&key) {
            env.storage().persistent().extend_ttl(&key, 1_000_000u32, 5_000_000u32);
        } else {}
    }

    // Deployed interface docs (unverified author text):
    // | Permissionless TTL renewal for the configured mappings.
    // |
    // | Both are persistent keys that user traffic may not touch often enough to
    // | keep alive on its own, and an archived symbol override stops the vault
    // | pricing at all — which blocks supplier exits, not just deposits.
    pub fn bump_config_mapping_ttl(env: Env, token: Address) {
        let oracle_symbol_symbol: Symbol = Symbol::new(&env, "OracleSymbol");
        let key = (oracle_symbol_symbol.clone(), token.clone());
        if env.storage().persistent().has(&key) {
            let text_2: Symbol = Symbol::new(&env, "OracleSymbol");
            let key_2 = (text_2.clone(), token.clone());
            env.storage().persistent().extend_ttl(&key_2, 1_000_000u32, 5_000_000u32);
            let text_3: Symbol = Symbol::new(&env, "RewardRoute");
            let key_3 = (text_3.clone(), token.clone());
            if env.storage().persistent().has(&key_3) {
                let text_4: Symbol = Symbol::new(&env, "RewardRoute");
                let key_4 = (text_4.clone(), token.clone());
                env.storage().persistent().extend_ttl(&key_4, 1_000_000u32, 5_000_000u32);
                let text_5: Symbol = Symbol::new(&env, "RewardMinRate");
                let key_5 = (text_5.clone(), token.clone());
                if env.storage().persistent().has(&key_5) {
                    let reward_min_rate_symbol: Symbol = Symbol::new(&env, "RewardMinRate");
                    let key_6 = (reward_min_rate_symbol.clone(), token.clone());
                    env.storage().persistent().extend_ttl(&key_6, 1_000_000u32, 5_000_000u32);
                } else {}
            } else {
                let text_4: Symbol = Symbol::new(&env, "RewardMinRate");
                let key_4 = (text_4.clone(), token.clone());
                if env.storage().persistent().has(&key_4) {
                    let text_5: Symbol = Symbol::new(&env, "RewardMinRate");
                    let key_5 = (text_5.clone(), token.clone());
                    env.storage().persistent().extend_ttl(&key_5, 1_000_000u32, 5_000_000u32);
                } else {}
            }
        } else {
            let text_2: Symbol = Symbol::new(&env, "RewardRoute");
            let key_2 = (text_2.clone(), token.clone());
            if env.storage().persistent().has(&key_2) {
                let text_3: Symbol = Symbol::new(&env, "RewardRoute");
                let key_3 = (text_3.clone(), token.clone());
                env.storage().persistent().extend_ttl(&key_3, 1_000_000u32, 5_000_000u32);
                let text_4: Symbol = Symbol::new(&env, "RewardMinRate");
                let key_4 = (text_4.clone(), token.clone());
                if env.storage().persistent().has(&key_4) {
                    let text_5: Symbol = Symbol::new(&env, "RewardMinRate");
                    let key_5 = (text_5.clone(), token.clone());
                    env.storage().persistent().extend_ttl(&key_5, 1_000_000u32, 5_000_000u32);
                } else {}
            } else {
                let text_3: Symbol = Symbol::new(&env, "RewardMinRate");
                let key_3 = (text_3.clone(), token.clone());
                if env.storage().persistent().has(&key_3) {
                    let text_4: Symbol = Symbol::new(&env, "RewardMinRate");
                    let key_4 = (text_4.clone(), token.clone());
                    env.storage().persistent().extend_ttl(&key_4, 1_000_000u32, 5_000_000u32);
                } else {}
            }
        }
    }
}
