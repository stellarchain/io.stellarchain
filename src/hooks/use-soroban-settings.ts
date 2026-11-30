"use client";

import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { parseSorobanSettings, SOROBAN_SETTINGS_PATH } from "@/lib/soroban-settings";

export function loadSorobanSettings(fresh: boolean) {
  return cachedRead(SOROBAN_SETTINGS_PATH, fresh, parseSorobanSettings);
}

export function useSorobanSettings() {
  return useExplorerQuery(SOROBAN_SETTINGS_PATH, loadSorobanSettings);
}
