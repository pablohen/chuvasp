const TIMEOUT_MS = 20_000;

/** A public source's JSON, with one retry. Errors start with `label`. */
export async function fetchJson(
  url: string,
  label: string,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  return withRetry(url, label, fetcher, (res) => res.json());
}

/**
 * A public source's page, with one retry unless `attempts` is 1. Errors start
 * with `label`.
 */
export async function fetchText(
  url: string,
  label: string,
  fetcher: typeof fetch = fetch,
  attempts: 1 | 2 = 2,
): Promise<string> {
  return withRetry(url, label, fetcher, (res) => res.text(), attempts);
}

async function withRetry<T>(
  url: string,
  label: string,
  fetcher: typeof fetch,
  read: (res: Response) => Promise<T>,
  attempts: 1 | 2 = 2,
): Promise<T> {
  const attempt = async () => {
    try {
      const res = await fetcher(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await read(res);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`${label}: ${reason}`, { cause });
    }
  };
  if (attempts === 1) return attempt();
  try {
    return await attempt();
  } catch {
    return attempt();
  }
}
