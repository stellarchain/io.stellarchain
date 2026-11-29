import { createOrionRelay } from "@/lib/orion-relay";

const relay = createOrionRelay(fetch, Date.now, notice => {
  console.warn(JSON.stringify({ service: "orion-relay", ...notice }));
});

export async function GET(
  request: Request,
  context: { params: Promise<{ path?: string[] }> },
) {
  const { path = [] } = await context.params;
  return relay(request, path);
}
