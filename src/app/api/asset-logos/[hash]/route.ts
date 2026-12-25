import { createAssetLogoRelay } from "@/lib/asset-logo-relay";
import { observeApi } from "@/lib/server-monitoring";

// A logo is named by the hash of its bytes: the same name is the same image
// whatever the network's history, so no network epoch guards this read.
const read = createAssetLogoRelay();

export const GET = observeApi("/api/asset-logos", async (request: Request, context: { params: Promise<{ hash: string }> }) => {
  const { hash } = await context.params;
  return read(request, hash);
});
