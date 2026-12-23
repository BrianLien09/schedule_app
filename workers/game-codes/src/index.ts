import { parseBahamutCodes, type BahamutCodeList } from './bahamut';

export interface Env {
  /** 允許跨網域呼叫的網站，逗號分隔；localhost 與區網開發一律放行 */
  ALLOWED_ORIGINS: string;
}

// ========== 資料來源 ==========

/** 路徑名稱對應來源文章；只開放清單內的來源，避免變成任意網址的代理 */
const SOURCES: Record<string, string> = {
  'reverse-1999': 'https://forum.gamer.com.tw/C.php?bsn=75028&snA=2034',
};

const UPSTREAM_TIMEOUT_MS = 8000;
/** 文章一天最多更新一兩次，半小時抓一次就夠新，也不會造成巴哈負擔 */
const CACHE_TTL_MS = 30 * 60 * 1000;

interface CodesPayload extends BahamutCodeList {
  game: string;
  sourceUrl: string;
  fetchedAt: string;
}

// ========== 記憶體快取 ==========

/** 不用 KV：isolate 被回收頂多多抓一次文章，不值得多一個要設定的資源 */
const cache = new Map<string, { value: CodesPayload; expiresAt: number }>();

function taipeiToday(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function loadCodes(game: string, sourceUrl: string): Promise<CodesPayload> {
  const cached = cache.get(game);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  try {
    const response = await fetch(sourceUrl, {
      headers: { Accept: 'text/html', 'User-Agent': 'game-codes-worker/1.0' },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`巴哈回應 ${response.status}`);

    const list = parseBahamutCodes(await response.text(), taipeiToday());
    const value: CodesPayload = { ...list, game, sourceUrl, fetchedAt: new Date().toISOString() };
    cache.set(game, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  } catch (error) {
    // 抓新的失敗時先給舊的，fetchedAt 會讓前端看得出這是多久以前的資料
    if (cached) return cached.value;
    throw error;
  }
}

// ========== CORS 與回應 ==========

/** localhost 與 192.168.x.x 都放行，手機連區網開發伺服器時才能測 */
const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3})(:\d+)?$/;

function corsHeaders(origin: string | null, env: Env): Record<string, string> {
  const allowed = env.ALLOWED_ORIGINS.split(',').map((item) => item.trim()).filter(Boolean);
  if (!origin || (!allowed.includes(origin) && !DEV_ORIGIN.test(origin))) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, maxAgeSeconds = 0): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': maxAgeSeconds > 0 ? `public, max-age=${maxAgeSeconds}` : 'no-store',
    },
  });
}

async function route(url: URL): Promise<Response> {
  if (url.pathname === '/') return json({ ok: true, endpoints: Object.keys(SOURCES).map((game) => `/codes/${game}`) }, 200);

  const game = /^\/codes\/([a-z0-9-]+)$/.exec(url.pathname)?.[1];
  if (!game || !Object.hasOwn(SOURCES, game)) return json({ error: 'Not found' }, 404);

  try {
    return json(await loadCodes(game, SOURCES[game]), 200, 300);
  } catch (error) {
    console.error(error);
    return json({ error: '兌換碼暫時抓不到，請稍後再試' }, 502);
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const cors = corsHeaders(request.headers.get('Origin'), env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: cors });

    const response = await route(new URL(request.url));
    for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
    return response;
  },
} satisfies ExportedHandler<Env>;
