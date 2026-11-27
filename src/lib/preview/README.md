# Preview data

Sample values for widgets designed ahead of the Orion API. Nothing here is chain
data.

- One file per page family (`accounts.ts`, `markets.ts`, ...), exporting typed
  constants named `PREVIEW_*`. Deterministic literals only: no clock, no random.
- Each constant's comment names its requirement id in
  [`docs/ORION-DATA-REQUIREMENTS.md`](../../../docs/ORION-DATA-REQUIREMENTS.md).
- Only a preview widget (a file named `*-preview.tsx` that shows `PreviewPill`)
  may import from here. A live widget never does, and a preview never replaces a
  live element.
- When Orion ships the endpoint, the widget reads it, the pill and the constant
  are deleted, and the requirement is marked delivered.
