export interface KvStore {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options: { expirationTtl: number },
  ): Promise<void>;
}

export const CACHE_TTL_SECONDS = 24 * 60 * 60;
export const DAILY_LIMIT_PER_IP = 10;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export async function cacheKey(payload: unknown): Promise<string> {
  return `result:${await sha256Hex(JSON.stringify(payload))}`;
}

export async function dailyKey(ip: string, now: Date): Promise<string> {
  return `daily:${now.toISOString().slice(0, 10)}:${(await sha256Hex(ip)).slice(0, 24)}`;
}

export async function dailyUsage(store: KvStore, key: string): Promise<number> {
  return Number((await store.get(key)) ?? '0') || 0;
}

export async function recordUsage(
  store: KvStore,
  key: string,
  current: number,
): Promise<void> {
  await store.put(key, String(current + 1), { expirationTtl: 26 * 60 * 60 });
}
