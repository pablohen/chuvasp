const TIMEOUT_MS = 20_000;
/** The longest real page has 68 KB. */
const MAX_PAGE_MB = 3;

/**
 * A public source's JSON, with one retry unless `attempts` is 1. Errors start
 * with `label`.
 */
export async function fetchJson(
  url: string,
  label: string,
  fetcher: typeof fetch = fetch,
  attempts: 1 | 2 = 2,
): Promise<unknown> {
  return withRetry(url, label, fetcher, (res) => res.json(), attempts);
}

/** The body as text, giving up as soon as it is too long. */
async function readPage(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.length;
    if (bytes > MAX_PAGE_MB * 1024 * 1024) {
      await reader.cancel();
      throw new Error(`page over ${MAX_PAGE_MB} MB`);
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Seconds a cache has held the response; 0 when it doesn't say. */
function ageOf(res: Response): number {
  const age = res.headers.get("Age") ?? "";
  return /^\d+$/.test(age) ? Number(age) : 0;
}

/**
 * A public source's page, with one retry unless `attempts` is 1. Fails if a
 * cache has held it for over `maxAge` seconds. Errors start with `label`.
 */
export async function fetchText(
  url: string,
  label: string,
  fetcher: typeof fetch = fetch,
  attempts: 1 | 2 = 2,
  maxAge = Number.POSITIVE_INFINITY,
): Promise<string> {
  const read = async (res: Response) => {
    const age = ageOf(res);
    if (age > maxAge) {
      await res.body?.cancel();
      throw new Error(`cached ${Math.floor(age / 60)} min ago`);
    }
    return readPage(res);
  };
  return withRetry(url, label, fetcher, read, attempts);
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
