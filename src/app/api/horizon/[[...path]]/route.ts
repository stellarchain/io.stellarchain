import { createOrionRelay } from "@/lib/orion-relay";

const relay = createOrionRelay();

export async function GET(
  request: Request,
  context: { params: Promise<{ path?: string[] }> },
) {
  const { path = [] } = await context.params;
  return relay(request, path);
}
