export const sorobanSettingsFixture = {
  network: "public", definition_version: "1",
  as_of: "2026-11-29T22:23:58Z", as_of_ledger: "65740988",
  snapshot: { id: "65740988", through_ledger: "65740988", closed_at: "2026-11-29T22:23:58Z" },
  coverage: { complete: false, source: "soroban_rpc_getLedgerEntries", through_ledger: "65740988", settings_count: 1 },
  settings: [{ setting_id: "ConfigSettingIdConfigSettingContractComputeV0", last_modified_ledger: "65080525" }],
  compute: { tx_max_instructions: "400000000", ledger_max_instructions: "580000000", last_modified_ledger: "65080525" },
};
