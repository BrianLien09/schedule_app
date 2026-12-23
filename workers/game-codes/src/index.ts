import { parseBahamutCodes, type BahamutCodeList } from './bahamut';
import { parseHoyoVersion, readAnnouncements } from './hoyoAnnouncements';
import { parseHoyoCodes } from './hoyoCodes';
import { findVersionPages, parseVersionEvents, type VersionEventList } from './versionEvents';

export interface Env {
  /** 允許跨網域呼叫的網站，逗號分隔；localhost 與區網開發一律放行 */
  ALLOWED_ORIGINS: string;
}

// ========== 資料來源 ==========

const UPSTREAM_TIMEOUT_MS = 8000;
/** 兩個來源一天最多更新一兩次，半小時抓一次就夠新，也不會造成對方負擔 */
const CACHE_TTL_MS = 30 * 60 * 1000;

interface SourceInfo {
  sourceUrl: string;
  fetchedAt: string;
}

type Payload = (BahamutCodeList | VersionEventList) & SourceInfo;

function taipeiToday(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function fetchSource(url: string, accept: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { Accept: accept, 'User-Agent': 'game-codes-worker/1.0' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} 回應 ${response.status}`);
  return response;
}

async function fetchHtml(url: string): Promise<string> {
  return (await fetchSource(url, 'text/html')).text();
}

async function fetchJson(url: string): Promise<unknown> {
  return (await fetchSource(url, 'application/json')).json();
}

async function loadBahamutCodes(sourceUrl: string): Promise<Payload> {
  const list = parseBahamutCodes(await fetchHtml(sourceUrl), taipeiToday());
  return { ...list, sourceUrl, fetchedAt: new Date().toISOString() };
}

/** 新版本的公告會提早一兩週貼出來，這段期間要繼續顯示還在進行的那一版 */
async function loadVersionEvents(homeUrl: string): Promise<Payload> {
  const pages = findVersionPages(await fetchHtml(homeUrl), homeUrl).slice(0, 2);
  if (pages.length === 0) throw new Error('官網首頁找不到版本活動一覽');

  let upcoming: Payload | null = null;
  for (const sourceUrl of pages) {
    const payload = { ...parseVersionEvents(await fetchHtml(sourceUrl)), sourceUrl, fetchedAt: new Date().toISOString() };
    if (payload.startsOn <= taipeiToday()) return payload;
    upcoming = payload;
  }
  if (!upcoming) throw new Error('沒有可用的版本活動');
  return upcoming;
}

/** 遊戲內公告畫面用的公開 API；region 指定台港澳服，時間才會是台灣時間 */
const HSR_ANNOUNCEMENTS = 'https://sg-hkrpg-api.hoyoverse.com/common/hkrpg_global/announcement/api/getAnnContent'
  + '?game=hkrpg&game_biz=hkrpg_global&bundle_id=hkrpg_global&platform=pc&region=prod_official_cht&level=70&channel_id=1&lang=zh-tw';

async function loadHsrEvents(): Promise<Payload> {
  const version = parseHoyoVersion(readAnnouncements(await fetchJson(HSR_ANNOUNCEMENTS)));
  // API 回的是 JSON，給人看的連結改放官網的公告列表
  return { ...version, sourceUrl: 'https://hsr.hoyoverse.com/zh-tw/news', fetchedAt: new Date().toISOString() };
}

async function loadHsrCodes(): Promise<Payload> {
  const list = parseHoyoCodes(await fetchJson('https://hoyo-codes.seria.moe/codes?game=hkrpg'));
  return { ...list, sourceUrl: 'https://hoyo-codes.seria.moe', fetchedAt: new Date().toISOString() };
}

/** 只開放清單內的路徑，避免變成任意網址的代理 */
const ROUTES: Record<string, () => Promise<Payload>> = {
  '/codes/reverse-1999': () => loadBahamutCodes('https://forum.gamer.com.tw/C.php?bsn=75028&snA=2034'),
  '/events/reverse-1999': () => loadVersionEvents('https://re1999.movergames.com/index.html'),
  '/codes/hsr': loadHsrCodes,
  '/events/hsr': loadHsrEvents,
};

// ========== 記憶體快取 ==========

/** 不用 KV：isolate 被回收頂多多抓一次，不值得多一個要設定的資源 */
const cache = new Map<string, { value: Payload; expiresAt: number }>();

async function loadCached(path: string, load: () => Promise<Payload>): Promise<Payload> {
  const cached = cache.get(path);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  try {
    const value = await load();
    cache.set(path, { value, expiresAt: Date.now() + CACHE_TTL_MS });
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
  if (url.pathname === '/') return json({ ok: true, endpoints: Object.keys(ROUTES) }, 200);
  if (!Object.hasOwn(ROUTES, url.pathname)) return json({ error: 'Not found' }, 404);

  try {
    return json(await loadCached(url.pathname, ROUTES[url.pathname]), 200, 300);
  } catch (error) {
    console.error(error);
    return json({ error: '資料暫時抓不到，請稍後再試' }, 502);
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
