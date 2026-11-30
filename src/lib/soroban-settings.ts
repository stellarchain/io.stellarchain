import { z } from "zod";
import { parseLedgerSequence } from "./ledger-sequence";
import { recordedChainTime, sameRecordedChainTime } from "./recorded-chain-time";

export const SOROBAN_SETTINGS_PATH = "/network/soroban_settings";

const amount = z.string().regex(/^(?:0|[1-9]\d{0,19})$/).nullish();
const signedAmount = z.string().regex(/^(?:0|-?[1-9]\d{0,19})$/).nullish();
const ledger = z.string().transform((value, context) => {
  const sequence = parseLedgerSequence(value);
  if (sequence !== null && String(sequence) === value) return sequence;
  context.addIssue({ code: "custom", message: "Expected a canonical ledger sequence" });
  return z.NEVER;
});
const modified = { last_modified_ledger: ledger.nullish() };
const schema = z.object({
  network: z.literal("public"),
  definition_version: z.literal("1"),
  as_of: recordedChainTime,
  as_of_ledger: ledger,
  snapshot: z.object({ id: ledger, through_ledger: ledger, closed_at: recordedChainTime }),
  coverage: z.object({
    complete: z.boolean(),
    through_ledger: ledger,
    settings_count: z.number().int().min(0).max(128),
    source: z.string().min(1).max(128),
  }),
  settings: z.array(z.object({
    setting_id: z.string().regex(/^ConfigSettingId[A-Za-z0-9_]+$/).max(128),
    last_modified_ledger: ledger,
  })).max(128),
  compute: z.object({
    ...modified,
    tx_max_instructions: amount,
    ledger_max_instructions: amount,
    fee_rate_per_instructions_increment: amount,
  }).nullish(),
  ledger_access: z.object({
    ...modified,
    tx_max_disk_read_entries: amount,
    ledger_max_disk_read_entries: amount,
    tx_max_write_ledger_entries: amount,
    ledger_max_write_ledger_entries: amount,
    tx_max_disk_read_bytes: amount,
    ledger_max_disk_read_bytes: amount,
    tx_max_write_bytes: amount,
    ledger_max_write_bytes: amount,
    fee_disk_read_ledger_entry_stroops: amount,
    fee_write_ledger_entry_stroops: amount,
    fee_write_1kb_stroops: amount,
  }).nullish(),
  bandwidth: z.object({
    ...modified,
    tx_max_size_bytes: amount,
    ledger_max_txs_size_bytes: amount,
  }).nullish(),
  state_archival: z.object({
    ...modified,
    min_temporary_ttl: amount,
    min_persistent_ttl: amount,
    max_entry_ttl: amount,
    persistent_rent_rate_denominator: amount,
    temp_rent_rate_denominator: amount,
  }).nullish(),
  rent_model: z.object({
    current_average_state_size_bytes: amount,
    latest_state_size_sample_bytes: amount,
    fee_write_1kb_stroops: amount,
    max_entry_ttl: amount,
    min_persistent_ttl: amount,
    min_temporary_ttl: amount,
    persistent_rent_rate_denominator: amount,
    temp_rent_rate_denominator: amount,
    rent_fee_1kb_high_stroops: amount,
    rent_fee_1kb_low_stroops: signedAmount,
    rent_fee_growth_factor: amount,
    soroban_state_target_size_bytes: amount,
  }).nullish(),
});

export type SorobanSettings = z.infer<typeof schema>;

export function parseSorobanSettings(value: unknown): SorobanSettings {
  const parsed = schema.safeParse(value);
  const invalid = "Orion returned inconsistent Soroban settings. Please try again.";
  if (!parsed.success) throw new Error(invalid);
  const { as_of, as_of_ledger, snapshot, coverage, settings, compute, ledger_access, bandwidth, state_archival, rent_model } = parsed.data;
  const modifiedSettings = new Map(settings.map(setting => [setting.setting_id, setting.last_modified_ledger]));
  const reportedModifications = [
    [compute?.last_modified_ledger, modifiedSettings.get("ConfigSettingIdConfigSettingContractComputeV0")],
    [ledger_access?.last_modified_ledger, modifiedSettings.get("ConfigSettingIdConfigSettingContractLedgerCostV0")],
    [bandwidth?.last_modified_ledger, modifiedSettings.get("ConfigSettingIdConfigSettingContractBandwidthV0")],
    [state_archival?.last_modified_ledger, modifiedSettings.get("ConfigSettingIdConfigSettingStateArchival")],
  ];
  const pairedRent = [
    [state_archival?.max_entry_ttl, rent_model?.max_entry_ttl],
    [state_archival?.min_temporary_ttl, rent_model?.min_temporary_ttl],
    [state_archival?.min_persistent_ttl, rent_model?.min_persistent_ttl],
    [state_archival?.persistent_rent_rate_denominator, rent_model?.persistent_rent_rate_denominator],
    [state_archival?.temp_rent_rate_denominator, rent_model?.temp_rent_rate_denominator],
    [ledger_access?.fee_write_1kb_stroops, rent_model?.fee_write_1kb_stroops],
  ];
  if (snapshot.id !== as_of_ledger || snapshot.through_ledger !== as_of_ledger ||
      !sameRecordedChainTime(snapshot.closed_at, as_of) || coverage.through_ledger !== as_of_ledger ||
      coverage.settings_count !== settings.length || modifiedSettings.size !== settings.length ||
      settings.some(setting => setting.last_modified_ledger > as_of_ledger) ||
      reportedModifications.some(([reported, listed]) => reported != null &&
        (reported > as_of_ledger || (listed != null && reported !== listed))) ||
      pairedRent.some(([first, second]) => first != null && second != null && first !== second)) {
    throw new Error(invalid);
  }
  return parsed.data;
}
