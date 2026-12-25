import { readOrion } from "@/lib/orion-gateway";
import { observeApi } from "@/lib/server-monitoring";

export const GET = observeApi("/api/orion", async (
  request: Request,
  context: { params: Promise<{ path?: string[] }> },
) => {
  const { path = [] } = await context.params;
  return readOrion(request, path);
});
