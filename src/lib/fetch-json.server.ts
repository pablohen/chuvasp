const TIMEOUT_MS = 20_000;

/** A public source's JSON, with one retry. Errors start with `label`. */
export async function fetchJson(
  url: string,
  label: string,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  const attempt = async () => {
    const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
    return res.json();
  };
  try {
    return await attempt();
  } catch {
    return attempt();
  }
}
