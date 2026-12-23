/**
 * 兌換碼 Worker 的網址
 *
 * 本機想連 `wrangler dev` 時，在 .env.local 加上 NEXT_PUBLIC_GAME_CODES_API_URL=http://localhost:8787。
 * 這不是機密，不用放 GitHub Secrets。
 */
const GAME_CODES_API_URL = (process.env.NEXT_PUBLIC_GAME_CODES_API_URL || 'https://game-codes.brianlien09.workers.dev')
  .replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 10_000;

/** @param path Worker 路徑，例如 codes/reverse-1999、events/reverse-1999 */
export async function fetchGameSource<T>(path: string): Promise<T> {
  const response = await fetch(`${GAME_CODES_API_URL}/${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`資料服務回應 ${response.status}`);
  return response.json() as Promise<T>;
}
