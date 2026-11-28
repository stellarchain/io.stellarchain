// Sample values for contract preview widgets. Nothing here is chain data.
// See docs/ORION-DATA-REQUIREMENTS.md.

/**
 * R-CON-1 · value moved through a contract per UTC day, by asset, valued in USD.
 * Fourteen sample days; `in` and `out` follow the order of `assets`.
 */
export const PREVIEW_CONTRACT_FLOWS = {
  assets: [
    { code: "USDC", tint: "var(--ios-blue)" },
    { code: "XLM", tint: "var(--ios-teal)" },
    { code: "Other", tint: "var(--ios-indigo)" },
  ],
  days: [
    { in: [182000, 64000, 12000], out: [171000, 59000, 9000] },
    { in: [205000, 71000, 15000], out: [188000, 66000, 13000] },
    { in: [164000, 58000, 9000], out: [176000, 61000, 11000] },
    { in: [221000, 83000, 18000], out: [197000, 74000, 14000] },
    { in: [248000, 91000, 21000], out: [226000, 88000, 19000] },
    { in: [193000, 77000, 13000], out: [214000, 81000, 16000] },
    { in: [176000, 62000, 10000], out: [169000, 57000, 8000] },
    { in: [233000, 96000, 24000], out: [201000, 79000, 17000] },
    { in: [287000, 112000, 31000], out: [259000, 104000, 26000] },
    { in: [264000, 99000, 27000], out: [281000, 108000, 29000] },
    { in: [219000, 84000, 19000], out: [232000, 92000, 22000] },
    { in: [301000, 121000, 36000], out: [268000, 101000, 28000] },
    { in: [342000, 138000, 41000], out: [297000, 119000, 33000] },
    { in: [318000, 127000, 38000], out: [329000, 131000, 37000] },
  ],
} as const;

/**
 * R-CON-2 · the contracts a contract calls and is called by, ranked by calls in
 * the period. Sample counterparts with generic names, not real contracts.
 */
export const PREVIEW_CONTRACT_RELATIONS = [
  { name: "Token contract", role: "Asset", direction: "out", calls: 41280 },
  { name: "Price oracle", role: "Oracle", direction: "out", calls: 18940 },
  { name: "Router", role: "DEX router", direction: "in", calls: 12650 },
  { name: "Liquidity pool", role: "Pool", direction: "out", calls: 7310 },
  { name: "Vault", role: "Strategy", direction: "in", calls: 3120 },
  { name: "Fee collector", role: "Treasury", direction: "out", calls: 980 },
] as const;

/**
 * R-CON-3 · a contract's executables over time, oldest first. Sample versions:
 * the hashes are shortened placeholders and the accounts are generic names.
 */
export const PREVIEW_CONTRACT_VERSIONS = [
  { version: 1, hash: "4be1907c…d2a6", ledger: 51204117, date: "9 Apr 2024", by: "Deployer account", bytes: 11840, event: "Deployed" },
  { version: 2, hash: "a37f52e0…19cb", ledger: 54877903, date: "21 Nov 2024", by: "Admin account", bytes: 12612, event: "Upgraded" },
  { version: 3, hash: "0d68c4f1…7e35", ledger: 58310446, date: "2 Jul 2025", by: "Admin account", bytes: 13104, event: "Upgraded" },
] as const;

/**
 * R-CON-3 · what the decompiler would reconstruct for each sample version, so
 * the diff view has two real texts to compare. Written by hand as an
 * illustration: it is not the output of any deployed contract.
 */
export const PREVIEW_CONTRACT_VERSION_SOURCES: Readonly<Record<number, string>> = {
  1: `#[contractimpl]
impl Vault {
    pub fn initialize(env: Env, admin: Address, token: Address) {
        if env.storage().instance().has(&DataKey::Admin) {
            panic_with_error!(&env, Error::AlreadyInitialized);
        }
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Token, &token);
    }

    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        let token = get_token(&env);
        token.transfer(&from, &env.current_contract_address(), &amount);
        let shares = amount;
        add_shares(&env, &from, shares);
        shares
    }

    pub fn withdraw(env: Env, to: Address, shares: i128) -> i128 {
        to.require_auth();
        let balance = get_shares(&env, &to);
        if shares > balance {
            panic_with_error!(&env, Error::InsufficientShares);
        }
        let amount = shares;
        remove_shares(&env, &to, shares);
        get_token(&env).transfer(&env.current_contract_address(), &to, &amount);
        amount
    }

    pub fn shares_of(env: Env, id: Address) -> i128 {
        get_shares(&env, &id)
    }
}
`,
  2: `#[contractimpl]
impl Vault {
    pub fn initialize(env: Env, admin: Address, token: Address, fee_bps: u32) {
        if env.storage().instance().has(&DataKey::Admin) {
            panic_with_error!(&env, Error::AlreadyInitialized);
        }
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::FeeBps, &fee_bps);
    }

    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        let token = get_token(&env);
        token.transfer(&from, &env.current_contract_address(), &amount);
        let shares = amount;
        add_shares(&env, &from, shares);
        shares
    }

    pub fn withdraw(env: Env, to: Address, shares: i128) -> i128 {
        to.require_auth();
        let balance = get_shares(&env, &to);
        if shares > balance {
            panic_with_error!(&env, Error::InsufficientShares);
        }
        let fee = shares * get_fee_bps(&env) as i128 / 10_000;
        let amount = shares - fee;
        remove_shares(&env, &to, shares);
        get_token(&env).transfer(&env.current_contract_address(), &to, &amount);
        amount
    }

    pub fn set_fee(env: Env, fee_bps: u32) {
        get_admin(&env).require_auth();
        env.storage().instance().set(&DataKey::FeeBps, &fee_bps);
    }

    pub fn shares_of(env: Env, id: Address) -> i128 {
        get_shares(&env, &id)
    }
}
`,
  3: `#[contractimpl]
impl Vault {
    pub fn initialize(env: Env, admin: Address, token: Address, fee_bps: u32) {
        if env.storage().instance().has(&DataKey::Admin) {
            panic_with_error!(&env, Error::AlreadyInitialized);
        }
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::FeeBps, &fee_bps);
    }

    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        require_not_paused(&env);
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        let token = get_token(&env);
        token.transfer(&from, &env.current_contract_address(), &amount);
        let shares = amount;
        add_shares(&env, &from, shares);
        env.events().publish((symbol_short!("deposit"), from), shares);
        shares
    }

    pub fn withdraw(env: Env, to: Address, shares: i128) -> i128 {
        to.require_auth();
        let balance = get_shares(&env, &to);
        if shares > balance {
            panic_with_error!(&env, Error::InsufficientShares);
        }
        let fee = (shares * get_fee_bps(&env) as i128 + 9_999) / 10_000;
        let amount = shares - fee;
        remove_shares(&env, &to, shares);
        get_token(&env).transfer(&env.current_contract_address(), &to, &amount);
        env.events().publish((symbol_short!("withdraw"), to), amount);
        amount
    }

    pub fn set_fee(env: Env, fee_bps: u32) {
        get_admin(&env).require_auth();
        if fee_bps > 500 {
            panic_with_error!(&env, Error::FeeTooHigh);
        }
        env.storage().instance().set(&DataKey::FeeBps, &fee_bps);
    }

    pub fn set_paused(env: Env, paused: bool) {
        get_admin(&env).require_auth();
        env.storage().instance().set(&DataKey::Paused, &paused);
    }

    pub fn shares_of(env: Env, id: Address) -> i128 {
        get_shares(&env, &id)
    }
}
`,
};

/**
 * R-CON-4 · read-only calls and what they would return. Sample functions,
 * arguments, results and simulation costs; no call is made anywhere.
 */
export const PREVIEW_CONTRACT_READS = [
  {
    name: "decimals",
    args: [],
    returns: "u32",
    result: "7",
    cost: { instructions: 54120, memoryBytes: 12480, entriesRead: 2, bytesRead: 13208 },
  },
  {
    name: "balance",
    args: [{ name: "id", type: "Address", value: "Sample account address" }],
    returns: "i128",
    result: "12500000000",
    note: "1,250.0000000 at 7 decimals",
    cost: { instructions: 118442, memoryBytes: 20912, entriesRead: 3, bytesRead: 13364 },
  },
  {
    name: "get_reserve",
    args: [{ name: "asset", type: "Address", value: "Sample token contract address" }],
    returns: "ReserveData",
    result: '{\n  "b_rate": "1004215330",\n  "d_rate": "1011870412",\n  "last_time": 1751463120,\n  "supplied": "84120045500000",\n  "borrowed": "31772918800000"\n}',
    cost: { instructions: 286915, memoryBytes: 41760, entriesRead: 4, bytesRead: 14920 },
  },
] as const;
/** R-CON-4 · the ledger the sample reads are stated against. */
export const PREVIEW_CONTRACT_READ_LEDGER = 58310446;

/**
 * R-CON-5 · who holds a contract token: accounts and contracts ranked by
 * balance, with their share of supply. Sample holders with generic names.
 */
export const PREVIEW_TOKEN_HOLDERS = {
  holders: 18432,
  top: [
    { name: "Liquidity pool", kind: "Contract", share: 0.214 },
    { name: "Lending market", kind: "Contract", share: 0.163 },
    { name: "Treasury", kind: "Account", share: 0.121 },
    { name: "Exchange hot wallet", kind: "Account", share: 0.087 },
    { name: "Vault", kind: "Contract", share: 0.052 },
    { name: "Market maker", kind: "Account", share: 0.031 },
  ],
} as const;

/**
 * R-CON-6 · a contract token's transfers per UTC day, with mints and burns.
 * Fourteen sample days.
 */
export const PREVIEW_TOKEN_TRANSFERS = [
  { transfers: 1820, mints: 12, burns: 4 },
  { transfers: 2105, mints: 9, burns: 7 },
  { transfers: 1640, mints: 15, burns: 3 },
  { transfers: 2210, mints: 21, burns: 9 },
  { transfers: 2480, mints: 18, burns: 12 },
  { transfers: 1930, mints: 7, burns: 5 },
  { transfers: 1760, mints: 11, burns: 2 },
  { transfers: 2330, mints: 24, burns: 8 },
  { transfers: 2870, mints: 31, burns: 14 },
  { transfers: 2640, mints: 19, burns: 17 },
  { transfers: 2190, mints: 13, burns: 6 },
  { transfers: 3010, mints: 28, burns: 11 },
  { transfers: 3420, mints: 36, burns: 15 },
  { transfers: 3180, mints: 27, burns: 19 },
] as const;

/**
 * R-CON-7 · what it would cost to extend a contract's instance, code and
 * storage entries by a number of days. Sample fees in XLM.
 */
export const PREVIEW_CONTRACT_RENT = {
  entries: 16,
  bytes: 21480,
  extensions: [
    { days: 30, fee: "0.0421307" },
    { days: 90, fee: "0.1263921" },
    { days: 180, fee: "0.2527842" },
  ],
} as const;
