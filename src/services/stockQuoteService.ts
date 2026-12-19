import type { ChartRange, SparkLine, StockChart, StockListEntry, StockMarket, StockQuote } from '@/utils/stocks';

/**
 * 台股報價 Worker 的網址
 *
 * 預設指向已部署的 workers.dev；本機想連 `wrangler dev` 測試時，
 * 在 .env.local 加上 NEXT_PUBLIC_STOCK_API_URL=http://localhost:8787 即可。
 * 這不是機密（任何人打開網頁都看得到），所以不用放 GitHub Secrets。
 */
export const STOCK_API_URL = (process.env.NEXT_PUBLIC_STOCK_API_URL || 'https://stock-quote.brianlien09.workers.dev')
  .replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 8000;

export interface QuoteResult {
  quotes: StockQuote[];
  /** 查不到的代號（打錯、已下市） */
  missing: string[];
  marketOpen: boolean;
  fetchedAt: string;
}

interface ListResult {
  updatedAt: string;
  stocks: StockListEntry[];
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${STOCK_API_URL}${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`股價服務回應 ${response.status}`);
  return response.json() as Promise<T>;
}

/** 數字欄位缺漏或不是數字時轉成 null */
function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * 把 Worker 回來的報價補齊成完整的 StockQuote
 *
 * 前端和 Worker 是分開部署的：Worker 還停在舊版時，回應可能少了開高低這類新欄位，
 * 直接拿去用會變成 undefined 讓畫面當掉，所以在進來的地方統一補成 null，
 * 畫面只需要處理「有值」和 null 兩種情況。
 */
function normalizeQuote(raw: StockQuote): StockQuote {
  return {
    ...raw,
    open: numberOrNull(raw.open),
    high: numberOrNull(raw.high),
    low: numberOrNull(raw.low),
    volume: numberOrNull(raw.volume),
    limitUp: numberOrNull(raw.limitUp),
    limitDown: numberOrNull(raw.limitDown),
  };
}

/** 查即時報價；symbols 由呼叫端去重，空陣列直接回空結果，不打 API */
export async function fetchQuotes(symbols: string[]): Promise<QuoteResult> {
  if (symbols.length === 0) return { quotes: [], missing: [], marketOpen: false, fetchedAt: new Date().toISOString() };
  const result = await getJson<QuoteResult>(`/quote?symbols=${encodeURIComponent(symbols.join(','))}`);
  return { ...result, quotes: (result.quotes ?? []).map(normalizeQuote) };
}

/**
 * 全部上市櫃股票清單，自動補全用
 *
 * 約 2,400 檔、50KB，整個分頁只抓一次放在記憶體，打字時直接在本機篩選，
 * 不用每打一個字就打一次 API。不存 localStorage：清單每天會變，而且體積不適合放那裡。
 */
let listPromise: Promise<StockListEntry[]> | null = null;

export function loadStockList(): Promise<StockListEntry[]> {
  listPromise ??= getJson<ListResult>('/list')
    .then((result) => result.stocks)
    .catch((error: unknown) => {
      // 失敗就清掉，下次聚焦輸入框時才能重試，不會整個分頁都卡在失敗狀態
      listPromise = null;
      throw error;
    });
  return listPromise;
}

// ========== 走勢圖 ==========

/** 單檔走勢圖（Yahoo K 棒＋本益比），market 從報價拿 */
export async function fetchChart(symbol: string, market: StockMarket, range: ChartRange): Promise<StockChart> {
  const query = `symbol=${encodeURIComponent(symbol)}&market=${market}&range=${range}`;
  return getJson<StockChart>(`/chart?${query}`);
}

/** 多檔當天小走勢，一次請求；沒有市場別（還沒拿到報價）的代號先略過 */
export async function fetchSparks(items: [string, StockMarket][]): Promise<SparkLine[]> {
  if (items.length === 0) return [];
  const symbols = items.map(([symbol, market]) => `${symbol}:${market}`).join(',');
  const result = await getJson<{ sparks: SparkLine[] }>(`/spark?symbols=${encodeURIComponent(symbols)}`);
  return result.sparks ?? [];
}
