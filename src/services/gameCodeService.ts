import type { RemoteCodeList } from '@/data/gameCodes';

/**
 * 兌換碼 Worker 的網址
 *
 * 本機想連 `wrangler dev` 時，在 .env.local 加上 NEXT_PUBLIC_GAME_CODES_API_URL=http://localhost:8787。
 * 這不是機密，不用放 GitHub Secrets。
 */
const GAME_CODES_API_URL = (process.env.NEXT_PUBLIC_GAME_CODES_API_URL || 'https://game-codes.brianlien09.workers.dev')
  .replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 10_000;

export async function fetchRemoteCodes(source: string): Promise<RemoteCodeList> {
  const response = await fetch(`${GAME_CODES_API_URL}/codes/${source}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`兌換碼服務回應 ${response.status}`);
  return response.json() as Promise<RemoteCodeList>;
}
