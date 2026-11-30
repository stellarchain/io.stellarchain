/** Keep provider requests on their selected origin in Node and Workers. */
export async function fetchWithoutRedirects(fetcher: typeof fetch, input: RequestInfo | URL, options: RequestInit): Promise<Response> {
  const response = await fetcher(input, { ...options, redirect: "manual" });
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    void response.body?.cancel().catch(() => {});
    throw new TypeError("Unexpected redirect on provider request.");
  }
  return response;
}
