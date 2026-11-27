"use client";

import { createContext, useContext } from "react";

// Keep the lightweight read-control context independent of the live network
// provider so query hooks share one stable module on initial and hot loads.
export const ExplorerPauseContext = createContext(false);

export function useExplorerPaused(): boolean {
  return useContext(ExplorerPauseContext);
}
