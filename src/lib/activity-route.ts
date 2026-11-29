/** Explicit tabs take precedence over legacy links that select records with a filter. */
export function activityView(params: Pick<URLSearchParams, "get" | "has">): "overview" | "records" {
  const view = params.get("view");
  if (view === "overview" || view === "records") return view;
  return params.has("result") || params.has("family") ? "records" : "overview";
}
