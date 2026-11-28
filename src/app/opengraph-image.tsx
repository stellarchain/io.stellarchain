import { shareCard } from "@/lib/share-card";

export const alt = "StellarChain, a live explorer for the Stellar network";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return shareCard({ eyebrow: "Stellar explorer", title: "The network, now", detail: "Every ledger, every transaction, as it happens." });
}
