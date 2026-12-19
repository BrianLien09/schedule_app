import {
  dailyToQuote,
  isMarketOpen,
  misToQuote,
  normalizeTwse,
  parseSymbols,
  type DailyClose,
  type MisResponse,
  type StockListEntry,
  type StockQuote,
  type TwseDailyRow,
} from './twse';
import {
  CHART_INTERVALS,
  isChartRange,
  normalizeValuations,
  parseChart,
  parseMarketSymbols,
  parseSpark,
  yahooSymbol,
  type StockValuation,
  type TwseValuationRow,
  type YahooChartResponse,
  type YahooSparkResponse,
} from './yahoo';
import {
  latestFinmindPer,
  normalizeFinmindOtc,
  type FinmindInfoRow,
  type FinmindPerRow,
  type FinmindResponse,
} from './finmind';

export interface Env {
  /** 允許跨網域呼叫的網站，逗號分隔；localhost 與區網開發一律放行 */
  ALLOWED_ORIGINS: string;
  /** FinMind API token（wrangler secret）；沒設也能用，只是額度算在 Cloudflare 共用的 IP 上 */
  FINMIND_TOKEN?: string;
}

// ========== 資料來源（全部是免費的公開 API） ==========

/** 證交所基本市況報導網站的即時報價，盤中約 5 秒更新一次 */
const MIS_URL = 'https://mis.twse.com.tw/stock/api/getStockInfo.jsp';
/** 證交所 openapi：上市個股日成交資訊（約 1,400 檔、300KB） */
const TWSE_DAILY_URL = 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL';
/** 證交所 openapi：上市個股本益比、殖利率、淨值比（約 120KB） */
const TWSE_VALUATION_URL = 'https://openapi.twse.com.tw/v1/exchangeReport/BWIBBU_ALL';
/** Yahoo Finance 走勢資料（非官方、免金鑰）；spark 一次最多 20 檔 */
const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart';
const YAHOO_SPARK_URL = 'https://query1.finance.yahoo.com/v7/finance/spark';
const SPARK_BATCH = 20;
/**
 * FinMind：上櫃清單與上櫃本益比
 *
 * 不用櫃買中心 openapi：它擋 Cloudflare 的 IP（一直轉址到錯誤頁），直接放棄。
 * 免費帳號每小時 600 次；清單 6 小時抓一次、本益比每檔每天查一次，一天只用幾十次。
 */
const FINMIND_URL = 'https://api.finmindtrade.com/api/v4/data';

const UPSTREAM_TIMEOUT_MS = 6000;

// ========== 每日資料的記憶體快取 ==========

/**
 * 股票清單、本益比這類一天只變一次的資料，放在 isolate 記憶體裡快取 6 小時
 *
 * 不用 KV：免費版 KV 一天只能寫 1,000 次，而且 workers.dev 網域上 Cache API 不會生效；
 * 記憶體快取在 isolate 被回收時會消失，頂多多抓一次 openapi，對免費額度沒有影響。
 */
const DAILY_TTL_MS = 6 * 60 * 60 * 1000;

async function fetchJson<T>(url: string, extraHeaders: Record<string, string> = {}): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (stock-quote worker)', ...extraHeaders },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${url} 回應 ${response.status}`);
  return response.json<T>();
}

/** 包一層記憶體快取：過期才重抓、同時多個請求只抓一次、抓新的失敗就先用舊的 */
function dailyCache<T>(loader: () => Promise<T>): () => Promise<T> {
  let cached: { value: T; expiresAt: number } | null = null;
  let loading: Promise<T> | null = null;
  return async () => {
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    loading ??= loader()
      .then((value) => {
        cached = { value, expiresAt: Date.now() + DAILY_TTL_MS };
        return value;
      })
      .finally(() => {
        loading = null;
      });
    try {
      return await loading;
    } catch (error) {
      // 抓新的失敗時，過期的舊資料總比沒有好
      if (cached) return cached.value;
      throw error;
    }
  };
}

interface DailyData {
  rows: DailyClose[];
  bySymbol: Map<string, DailyClose>;
}

/** 上市每日收盤：清單的上市部分＋即時報價抓不到時的備援 */
const getDaily = dailyCache<DailyData>(async () => {
  const rows = normalizeTwse(await fetchJson<TwseDailyRow[]>(TWSE_DAILY_URL));
  return { rows, bySymbol: new Map(rows.map((row) => [row.symbol, row])) };
});

/** 上市本益比整包（約 120KB）；上櫃改一檔一檔問 FinMind */
const getTwseValuations = dailyCache<Map<string, StockValuation>>(async () => (
  normalizeValuations(await fetchJson<TwseValuationRow[]>(TWSE_VALUATION_URL))
));

// ========== FinMind：上櫃清單與本益比 ==========

/** 每個請求都要帶 env 裡的 token，存在模組變數裡給 dailyCache 的 loader 用 */
let finmindToken = '';

async function fetchFinmind<T>(params: string): Promise<T[]> {
  const headers: Record<string, string> = finmindToken ? { Authorization: `Bearer ${finmindToken}` } : {};
  const result = await fetchJson<FinmindResponse<T>>(`${FINMIND_URL}?${params}`, headers);
  // FinMind 額度用完或權限不足時 HTTP 也可能是 200，要看 body 裡的 status
  if (result.status !== 200) throw new Error(`FinMind 回應 ${result.status}：${result.msg}`);
  return result.data ?? [];
}

/** 上櫃股票清單（含 ETF），原始資料約 600KB，整理後只留代號、名稱 */
const getFinmindOtcList = dailyCache<StockListEntry[]>(async () => (
  normalizeFinmindOtc(await fetchFinmind<FinmindInfoRow>('dataset=TaiwanStockInfo'))
));

/** 單檔本益比快取一天；只存最近查過的幾百檔，避免 isolate 記憶體一直長 */
const PER_CACHE_LIMIT = 500;
const perCache = new Map<string, { value: StockValuation | null; expiresAt: number }>();

async function getFinmindValuation(symbol: string): Promise<StockValuation | null> {
  const cached = perCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  // 往前查 10 天，遇到連假也拿得到最近一個交易日
  const start = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const rows = await fetchFinmind<FinmindPerRow>(
    `dataset=TaiwanStockPER&data_id=${encodeURIComponent(symbol)}&start_date=${start}`,
  );
  const value = latestFinmindPer(rows);
  if (perCache.size >= PER_CACHE_LIMIT) perCache.clear();
  perCache.set(symbol, { value, expiresAt: Date.now() + DAILY_TTL_MS });
  return value;
}

/** 本益比：上市查證交所整包、上櫃問 FinMind；抓不到回 null，不影響走勢圖 */
async function getValuation(symbol: string, market: 'tse' | 'otc'): Promise<StockValuation | null> {
  if (market === 'tse') {
    const all = await getTwseValuations().catch(() => null);
    return all?.get(symbol) ?? null;
  }
  return getFinmindValuation(symbol).catch((error: unknown) => {
    console.warn(`FinMind 本益比 ${symbol} 失敗`, error);
    return null;
  });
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

// ========== 走勢圖 ==========

/**
 * 單檔走勢：Yahoo 的 K 棒＋本益比（上市證交所、上櫃 FinMind）
 *
 * 前端從報價就知道是上市還是上櫃，直接帶 market 參數，Worker 不用再查清單判斷。
 * 本益比抓不到不影響走勢圖，回 null 就好。
 */
async function handleChart(url: URL): Promise<Response> {
  const symbol = parseSymbols(url.searchParams.get('symbol'))[0];
  const market = url.searchParams.get('market');
  const range = url.searchParams.get('range');
  if (!symbol || (market !== 'tse' && market !== 'otc') || !isChartRange(range)) {
    return json({ error: '請帶 symbol、market（tse／otc）與 range（1d／5d／1mo／6mo／1y）' }, 400);
  }

  const chartUrl = `${YAHOO_CHART_URL}/${yahooSymbol(symbol, market)}?range=${range}&interval=${CHART_INTERVALS[range]}`;
  const [chart, valuation] = await Promise.all([
    fetchJson<YahooChartResponse>(chartUrl),
    getValuation(symbol, market),
  ]);
  const parsed = parseChart(symbol, range, chart, valuation);
  if (!parsed) return json({ error: `查不到 ${symbol} 的走勢` }, 404);
  // 1 日圖盤中一直在長，快取短；其他區間收盤後才會變，快取一小時
  return json(parsed, 200, range === '1d' && isMarketOpen(new Date()) ? 60 : 3600);
}

/** 關注卡片的小走勢：一次查多檔當天的 5 分 K，Yahoo spark 每批最多 20 檔 */
async function handleSpark(url: URL): Promise<Response> {
  const pairs = parseMarketSymbols(url.searchParams.get('symbols'), 40);
  if (pairs.length === 0) return json({ error: '請帶 symbols，例如 ?symbols=2330:tse,6488:otc' }, 400);

  const batches: string[][] = [];
  for (let index = 0; index < pairs.length; index += SPARK_BATCH) {
    batches.push(pairs.slice(index, index + SPARK_BATCH).map(([symbol, market]) => yahooSymbol(symbol, market)));
  }
  const results = await Promise.all(batches.map((batch) => (
    fetchJson<YahooSparkResponse>(`${YAHOO_SPARK_URL}?symbols=${encodeURIComponent(batch.join(','))}&range=1d&interval=5m`)
  )));
  const sparks = results.flatMap(parseSpark);
  return json({ sparks }, 200, isMarketOpen(new Date()) ? 60 : 3600);
}

// ========== 股票清單（自動補全用） ==========

/**
 * 上市來自證交所每日行情、上櫃來自 FinMind，兩邊同時抓
 *
 * 任一邊失敗還是回另一邊；兩邊都沒有才算錯誤。
 */
async function handleList(): Promise<Response> {
  const [daily, otc] = await Promise.all([
    getDaily().catch((error: unknown) => {
      console.warn('證交所上市清單失敗', error);
      return null;
    }),
    getFinmindOtcList().catch((error: unknown) => {
      console.warn('FinMind 上櫃清單失敗', error);
      return [] as StockListEntry[];
    }),
  ]);
  const listed: StockListEntry[] = (daily?.rows ?? []).map((row) => [row.symbol, row.name, row.market]);
  const stocks = [...listed, ...otc];

  if (stocks.length === 0) return json({ error: '股票清單暫時抓不到，請稍後再試' }, 502);
  // 少了任一邊時只讓瀏覽器快取 5 分鐘，不然補全會缺一半缺 6 小時
  const complete = listed.length > 0 && otc.length > 0;
  return json({ updatedAt: daily?.rows[0]?.date ?? '', stocks }, 200, complete ? 6 * 60 * 60 : 300);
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
    finmindToken = env.FINMIND_TOKEN ?? '';
    const cors = corsHeaders(request.headers.get('Origin'), env);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: cors });

    let response: Response;
    try {
      if (url.pathname === '/quote') response = await handleQuote(url);
      else if (url.pathname === '/list') response = await handleList();
      else if (url.pathname === '/chart') response = await handleChart(url);
      else if (url.pathname === '/spark') response = await handleSpark(url);
      else if (url.pathname === '/') response = json({ ok: true, endpoints: ['/quote?symbols=2330,0050', '/list', '/chart?symbol=2330&market=tse&range=1d', '/spark?symbols=2330:tse,6488:otc'] }, 200);
      else response = json({ error: 'Not found' }, 404);
    } catch (error) {
      console.error(error);
      response = json({ error: '股價資料暫時抓不到，請稍後再試' }, 502);
    }

    for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
    return response;
  },
} satisfies ExportedHandler<Env>;
