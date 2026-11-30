import { ImageResponse } from "next/og";
import { cardText, type CardKind, type CardText } from "./share-card-text";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";
import { SITE_URL, SITE_URL_FALLBACK } from "./site";

/**
 * The image a link to the explorer shows when it is shared. Drawn from the
 * route alone: no upstream read, so a card renders even when the network
 * source is slow, and rendering one costs no API call.
 */
export const CARD_SIZE = { width: 1200, height: 630 } as const;
export const CARD_CONTENT_TYPE = "image/png";

const host = SITE_URL === SITE_URL_FALLBACK ? "" : new URL(SITE_URL).host;
const titleSize = (title: string) => (title.length <= 10 ? 132 : title.length <= 16 ? 104 : title.length <= 22 ? 84 : 68);

function Mark() {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64">
      <rect width="64" height="64" rx="20" fill="#1c1c24" />
      <g fill="none" stroke="#ffffff" strokeWidth="2.1" transform="rotate(-25 32 32)">
        <circle cx="32" cy="32" r="20" />
        <ellipse cx="32" cy="32" rx="9" ry="20" />
        <path d="M13 26h38M13 38h38" />
      </g>
      <circle cx="48" cy="14" r="6" fill="#fdda24" stroke="#1c1c24" strokeWidth="3" />
    </svg>
  );
}

export function shareCard({ eyebrow, title, detail }: CardText): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "60px 72px",
          color: "#ffffff",
          backgroundColor: "#0b0b0f",
          backgroundImage: "radial-gradient(circle at 92% 0%, rgba(253, 218, 36, 0.18), rgba(253, 218, 36, 0) 46%), radial-gradient(circle at 0% 100%, rgba(10, 132, 255, 0.22), rgba(10, 132, 255, 0) 52%)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <Mark />
            <div style={{ display: "flex", marginLeft: 20, fontSize: 38, letterSpacing: -0.5 }}>StellarChain</div>
          </div>
          <div style={{ display: "flex", padding: "10px 24px", borderRadius: 999, border: "1px solid rgba(255, 255, 255, 0.2)", fontSize: 24, color: "rgba(255, 255, 255, 0.76)" }}>Stellar {EXPLORER_NETWORK.label}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 28, letterSpacing: 5, textTransform: "uppercase", color: "#fdda24" }}>{eyebrow}</div>
          <div style={{ display: "flex", marginTop: 14, fontSize: titleSize(title), letterSpacing: -2, lineHeight: 1.08 }}>{title}</div>
          <div style={{ display: "flex", marginTop: 18, fontSize: 34, color: "rgba(255, 255, 255, 0.7)" }}>{detail}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 24, color: "rgba(255, 255, 255, 0.52)" }}>
          <div style={{ display: "flex" }}>Ledgers, transactions, accounts, assets and Soroban contracts, live</div>
          <div style={{ display: "flex" }}>{host}</div>
        </div>
      </div>
    ),
    CARD_SIZE,
  );
}

/** The card of a record page, for that route's `opengraph-image` file. */
export function entityShareCard(kind: CardKind) {
  return async function Image({ params }: { params: Promise<Record<string, string | undefined>> }) {
    return shareCard(cardText(kind, await params));
  };
}
