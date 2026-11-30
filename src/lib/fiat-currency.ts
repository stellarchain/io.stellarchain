export const FIAT_CURRENCIES = ["USD", "EUR", "GBP"] as const;
export type FiatCurrency = (typeof FIAT_CURRENCIES)[number];
