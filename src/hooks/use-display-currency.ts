"use client";

import { useSyncExternalStore } from "react";
import { createBrowserStorageChannel } from "@/lib/browser-storage-channel";
import { FIAT_CURRENCIES, type FiatCurrency } from "@/lib/fiat-currency";

const currencyStorage = createBrowserStorageChannel(
  "stellarchain-display-currency", "display-currency-change", "USD",
);

function isFiatCurrency(value: string): value is FiatCurrency {
  return FIAT_CURRENCIES.some(currency => currency === value);
}

export function useDisplayCurrency() {
  const value = useSyncExternalStore(
    currencyStorage.subscribe, currencyStorage.getSnapshot, currencyStorage.getServerSnapshot,
  );
  return isFiatCurrency(value) ? value : "USD";
}

export function setDisplayCurrency(value: string) {
  if (!isFiatCurrency(value)) return;
  try {
    currencyStorage.write(value);
  } catch {}
}
