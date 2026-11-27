import { createDirectoryRelay } from "@/lib/directory-relay";

// Labels come only from the StellarChain Directory, verified against its manifest.
const relay = createDirectoryRelay();

export async function GET(request: Request) {
  return relay(request);
}
