import { readOrion } from "@/lib/orion-gateway";

export async function GET(
  request: Request,
  context: { params: Promise<{ path?: string[] }> },
) {
  const { path = [] } = await context.params;
  return readOrion(request, path);
}
