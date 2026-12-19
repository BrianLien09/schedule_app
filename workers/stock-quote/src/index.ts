import {
  dailyToQuote,
  isMarketOpen,
  misToQuote,
  normalizeTpex,
  normalizeTwse,
  parseSymbols,
  type DailyClose,
  type MisResponse,
  type StockListEntry,
  type StockQuote,
  type TpexDailyRow,
  type TwseDailyRow,
} from './twse';

export interface Env {
  /** 允許跨網域呼叫的網站，逗號分隔；localhost 與區網開發一律放行 */
  ALLOWED_ORIGINS: string;
}

// ========== 資料來源（全部是免費、免金鑰的公開 API） ==========

/** 證交所基本市況報導網站的即時報價，盤中約 5 秒更新一次 */
const MIS_URL = 'https://mis.twse.com.tw/stock/api/getStockInfo.jsp';
/** 證交所 openapi：上市個股日成交資訊（約 1,400 檔、300KB） */
const TWSE_DAILY_URL = 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL';
/**
 * 櫃買中心 openapi：上櫃股票收盤行情（約 1,000 檔、360KB）
 *
 * 不用 tpex_mainboard_daily_close_quotes：那支含一萬多檔權證、5MB，
 * 免費版 Worker 每次請求只有 10ms CPU，光 JSON.parse 就可能超時。
 */
const TPEX_DAILY_URL = 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes';

const UPSTREAM_TIMEOUT_MS = 6000;

// ========== 每日收盤資料的記憶體快取 ==========

/**
 * 股票清單一天只變一次，放在 isolate 記憶體裡快取 6 小時
 *
 * 不用 KV：免費版 KV 一天只能寫 1,000 次，而且 workers.dev 網域上 Cache API 不會生效；
 * 記憶體快取在 isolate 被回收時會消失，頂多多抓一次 openapi，對免費額度沒有影響。
 */
const DAILY_TTL_MS = 6 * 60 * 60 * 1000;
/** 只抓到一邊（另一邊掛掉）時，快取短一點，盡快再試 */
const PARTIAL_TTL_MS = 10 * 60 * 1000;

interface DailyCache {
  rows: DailyClose[];
  bySymbol: Map<string, DailyClose>;
  expiresAt: number;
}

let dailyCache: DailyCache | null = null;
let dailyLoading: Promise<DailyCache> | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (stock-quote worker)' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${url} 回應 ${response.status}`);
  return response.json<T>();
}

async function loadDaily(): Promise<DailyCache> {
  const [twse, tpex] = await Promise.allSettled([
    fetchJson<TwseDailyRow[]>(TWSE_DAILY_URL),
    fetchJson<TpexDailyRow[]>(TPEX_DAILY_URL),
  ]);
  if (twse.status === 'rejected' && tpex.status === 'rejected') {
    throw new Error('證交所與櫃買中心的收盤資料都抓不到');
  }
  const rows = [
    ...(twse.status === 'fulfilled' ? normalizeTwse(twse.value) : []),
    ...(tpex.status === 'fulfilled' ? normalizeTpex(tpex.value) : []),
  ];
  const partial = twse.status === 'rejected' || tpex.status === 'rejected';
  return {
    rows,
    bySymbol: new Map(rows.map((row) => [row.symbol, row])),
    expiresAt: Date.now() + (partial ? PARTIAL_TTL_MS : DAILY_TTL_MS),
  };
}

/** 同一個 isolate 同時有好幾個請求進來時，只抓一次 openapi */
async function getDaily(): Promise<DailyCache> {
  if (dailyCache && dailyCache.expiresAt > Date.now()) return dailyCache;
  dailyLoading ??= loadDaily()
    .then((cache) => {
      dailyCache = cache;
      return cache;
    })
    .finally(() => {
      dailyLoading = null;
    });
  try {
    return await dailyLoading;
  } catch (error) {
    // 抓新的失敗時，過期的舊清單總比沒有好
    if (dailyCache) return dailyCache;
    throw error;
  }
}

// ========== 即時報價 ==========

/**
 * 向 MIS 查即時報價
 *
 * 前端只存代號、不存市場別，所以每檔同時問上市與上櫃（tse_2330.tw|otc_2330.tw），
 * MIS 只會回傳真的存在的那一個，省掉先查清單判斷市場的步驟。
 */
async function fetchMisQuotes(symbols: string[]): Promise<StockQuote[]> {
  const channels = symbols.flatMap((symbol) => [`tse_${symbol}.tw`, `otc_${symbol}.tw`]).join('|');
  const url = `${MIS_URL}?ex_ch=${encodeURIComponent(channels)}&json=1&delay=0&_=${Date.now()}`;
  const data = await fetchJson<MisResponse>(url);
  return (data.msgArray ?? [])
    .map(misToQuote)
    .filter((quote): quote is StockQuote => quote !== null);
}

async function handleQuote(url: URL): Promise<Response> {
  const symbols = parseSymbols(url.searchParams.get('symbols'));
  if (symbols.length === 0) return json({ error: '請帶 symbols 參數，例如 ?symbols=2330,0050' }, 400);

  // MIS 掛掉不算失敗，下面會用每日收盤補
  const live = await fetchMisQuotes(symbols).catch((error: unknown) => {
    console.warn('MIS 即時報價失敗', error);
    return [];
  });
  const quotes = new Map(live.map((quote) => [quote.symbol, quote]));

  // ========== 備援：即時報價沒拿到的，改用每日收盤行情 ==========
  const lacking = symbols.filter((symbol) => !quotes.has(symbol));
  if (lacking.length > 0) {
    const daily = await getDaily().catch(() => null);
    for (const symbol of lacking) {
      const row = daily?.bySymbol.get(symbol);
      const quote = row ? dailyToQuote(row) : null;
      if (quote) quotes.set(symbol, quote);
    }
  }

  const marketOpen = isMarketOpen(new Date());
  return json(
    {
      quotes: symbols.map((symbol) => quotes.get(symbol)).filter(Boolean),
      missing: symbols.filter((symbol) => !quotes.has(symbol)),
      marketOpen,
      fetchedAt: new Date().toISOString(),
    },
    200,
    // 盤中快取 15 秒，同一個人連按重新整理不會一直打 MIS；收盤後資料不會變，快取久一點
    marketOpen ? 15 : 300,
  );
}

// ========== 股票清單（自動補全用） ==========

async function handleList(): Promise<Response> {
  const daily = await getDaily();
  const stocks: StockListEntry[] = daily.rows.map((row) => [row.symbol, row.name, row.market]);
  return json({ updatedAt: daily.rows[0]?.date ?? '', stocks }, 200, 6 * 60 * 60);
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

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const cors = corsHeaders(request.headers.get('Origin'), env);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: cors });

    let response: Response;
    try {
      if (url.pathname === '/quote') response = await handleQuote(url);
      else if (url.pathname === '/list') response = await handleList();
      else if (url.pathname === '/') response = json({ ok: true, endpoints: ['/quote?symbols=2330,0050', '/list'] }, 200);
      else response = json({ error: 'Not found' }, 404);
    } catch (error) {
      console.error(error);
      response = json({ error: '股價資料暫時抓不到，請稍後再試' }, 502);
    }

    for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
    return response;
  },
} satisfies ExportedHandler<Env>;
