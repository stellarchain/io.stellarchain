import { useState } from "react";
import { steadyStatus, type ConnectionStatus } from "@/lib/live-status";

/** The connection status as it is worth showing: see `steadyStatus`. */
export function useSteadyStatus(status: ConnectionStatus): ConnectionStatus {
  const [wasLive, setWasLive] = useState(status === "live");
  const { shown, live } = steadyStatus(status, wasLive);
  if (live !== wasLive) setWasLive(live);
  return shown;
}
