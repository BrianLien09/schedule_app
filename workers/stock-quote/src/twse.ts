/**
 * 證交所／櫃買中心回傳資料的解析
 *
 * 這個檔案只放純函式、不碰 Workers 的型別，schedule-app 的測試可以直接 import 進來驗證，
 * 不用另外幫 Worker 裝一套測試框架。
 */

// ========== 對外的資料格式 ==========

/** tse = 上市、otc = 上櫃，跟 MIS 即時報價 API 的 ex_ch 前綴一致 */
export type StockMarket = 'tse' | 'otc';

/** 股票清單的一筆：[代號, 名稱, 市場]，用陣列而不是物件，整份清單可以小一半 */
export type StockListEntry = [string, string, StockMarket];

export interface StockQuote {
  symbol: string;
  name: string;
  market: StockMarket;
  /** 最新價：盤中是最近一筆成交，收盤後就是收盤價 */
  price: number;
  /** 昨收，算今日漲跌用 */
  prevClose: number;
  change: number;
  /** 漲跌幅，0.0123 代表 +1.23% */
  changeRatio: number;
  /** 今日開盤、最高、最低；還沒開盤或沒成交時是 null，關注清單畫當日區間用 */
  open: number | null;
  high: number | null;
  low: number | null;
  /** 報價日期 YYYY-MM-DD */
  date: string;
  /** 報價時間 HH:MM:SS；用每日收盤資料補的報價沒有時間 */
  time: string;
  /** mis = 即時報價；daily = 盤後收盤行情（即時報價抓不到時的備援） */
  source: 'mis' | 'daily';
}

// ========== 股票清單 ==========

/**
 * 只留股票、ETF、ETN、REITs，濾掉權證
 *
 * 一般股票是 4 碼；ETF 與 ETN 是 00／01／02 開頭的 5～6 碼，可能帶一個英文字尾（00679B、00631L）。
 * 權證是 03～08、7 開頭的 6 碼純數字，留著會讓搜尋結果被上萬檔權證洗版。
 */
const LISTABLE_SYMBOL = /^(\d{4}|0[0-2]\d{3,4}[A-Z]?)$/;

export function isListableSymbol(symbol: string): boolean {
  return LISTABLE_SYMBOL.test(symbol);
}

/** 證交所 openapi「STOCK_DAY_ALL」的一筆 */
export interface TwseDailyRow {
  Code: string;
  Name: string;
  OpeningPrice?: string;
  HighestPrice?: string;
  LowestPrice?: string;
  ClosingPrice: string;
  Change: string;
  Date: string;
}

/** 櫃買中心 openapi「tpex_mainboard_quotes」的一筆 */
export interface TpexDailyRow {
  SecuritiesCompanyCode: string;
  CompanyName: string;
  Open?: string;
  High?: string;
  Low?: string;
  Close: string;
  Change: string;
  Date: string;
}

/** 每日收盤資料整理成統一格式，清單與備援報價共用同一份 */
export interface DailyClose {
  symbol: string;
  name: string;
  market: StockMarket;
  /** 沒有成交時是 null（例如暫停交易），不能拿來當報價 */
  close: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  change: number;
  date: string;
}

/** 民國年日期 1151218 → 2026-12-18 */
export function rocDateToKey(roc: string): string {
  const match = /^(\d{2,3})(\d{2})(\d{2})$/.exec(roc.trim());
  if (!match) return '';
  return `${Number(match[1]) + 1911}-${match[2]}-${match[3]}`;
}

/** 「---」「」「-0.18 」這類欄位統一轉數字，轉不出來回傳 null */
function parseNumber(text: string | undefined): number | null {
  if (!text) return null;
  const value = Number(text.trim().replace(/,/g, ''));
  return text.trim() !== '' && Number.isFinite(value) ? value : null;
}

export function normalizeTwse(rows: TwseDailyRow[]): DailyClose[] {
  return rows
    .filter((row) => isListableSymbol(row.Code))
    .map((row) => ({
      symbol: row.Code,
      name: row.Name.trim(),
      market: 'tse' as const,
      close: parseNumber(row.ClosingPrice),
      open: parseNumber(row.OpeningPrice),
      high: parseNumber(row.HighestPrice),
      low: parseNumber(row.LowestPrice),
      change: parseNumber(row.Change) ?? 0,
      date: rocDateToKey(row.Date),
    }));
}

export function normalizeTpex(rows: TpexDailyRow[]): DailyClose[] {
  return rows
    .filter((row) => isListableSymbol(row.SecuritiesCompanyCode))
    .map((row) => ({
      symbol: row.SecuritiesCompanyCode,
      name: row.CompanyName.trim(),
      market: 'otc' as const,
      close: parseNumber(row.Close),
      open: parseNumber(row.Open),
      high: parseNumber(row.High),
      low: parseNumber(row.Low),
      change: parseNumber(row.Change) ?? 0,
      date: rocDateToKey(row.Date),
    }));
}

/** 每日收盤 → 備援報價；昨收用「收盤 − 漲跌」反推，openapi 沒有直接給昨收 */
export function dailyToQuote(daily: DailyClose): StockQuote | null {
  if (daily.close === null || daily.close <= 0) return null;
  const prevClose = roundPrice(daily.close - daily.change);
  return {
    symbol: daily.symbol,
    name: daily.name,
    market: daily.market,
    price: daily.close,
    prevClose,
    change: daily.change,
    changeRatio: prevClose > 0 ? daily.change / prevClose : 0,
    open: daily.open,
    high: daily.high,
    low: daily.low,
    date: daily.date,
    time: '',
    source: 'daily',
  };
}

// ========== MIS 即時報價 ==========

/** mis.twse.com.tw getStockInfo.jsp 回傳的一筆，只列有用到的欄位 */
export interface MisRow {
  /** 代號 */
  c: string;
  /** 簡稱 */
  n: string;
  /** tse／otc */
  ex: string;
  /** 最近成交價，這一刻沒成交時是「-」 */
  z?: string;
  /** 上一筆成交價 */
  pz?: string;
  /** 五檔買價，底線分隔 */
  b?: string;
  /** 五檔賣價 */
  a?: string;
  /** 昨收 */
  y?: string;
  /** 開盤、最高、最低 */
  o?: string;
  h?: string;
  l?: string;
  /** 日期 YYYYMMDD */
  d?: string;
  /** 時間 HH:MM:SS */
  t?: string;
}

export interface MisResponse {
  msgArray?: MisRow[];
}

/** 浮點數相減會出現 2124.9999999，股價最多兩位小數，統一修掉 */
function roundPrice(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 五檔字串取第一檔：「2125.0000_2120.0000_」→ 2125 */
function firstLevel(levels: string | undefined): number | null {
  if (!levels) return null;
  return parseNumber(levels.split('_')[0]);
}

/**
 * 從 MIS 的一筆挑出「現在大概值多少」
 *
 * 盤中常常這一秒沒有成交，z 會是「-」，這時依序退回上一筆成交、最佳買價、最佳賣價，
 * 都沒有（開盤前）才用昨收，庫存市值就不會突然變成 0。
 */
export function pickMisPrice(row: MisRow): number | null {
  const candidates = [row.z, row.pz].map(parseNumber);
  candidates.push(firstLevel(row.b), firstLevel(row.a), parseNumber(row.y));
  const price = candidates.find((value) => value !== null && value > 0);
  return price ?? null;
}

/** 開高低在還沒成交時是「-」，轉成 null 而不是 0，前端才知道不要畫區間 */
function positiveOrNull(text: string | undefined): number | null {
  const value = parseNumber(text);
  return value !== null && value > 0 ? value : null;
}

export function misToQuote(row: MisRow): StockQuote | null {
  const price = pickMisPrice(row);
  const prevClose = parseNumber(row.y) ?? 0;
  if (price === null || (row.ex !== 'tse' && row.ex !== 'otc')) return null;
  const change = prevClose > 0 ? roundPrice(price - prevClose) : 0;
  const day = row.d ?? '';
  return {
    symbol: row.c,
    name: row.n,
    market: row.ex,
    price: roundPrice(price),
    prevClose,
    change,
    changeRatio: prevClose > 0 ? change / prevClose : 0,
    open: positiveOrNull(row.o),
    high: positiveOrNull(row.h),
    low: positiveOrNull(row.l),
    date: /^\d{8}$/.test(day) ? `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}` : '',
    time: row.t ?? '',
    source: 'mis',
  };
}

// ========== 請求參數 ==========

/** 一次最多查幾檔：個人庫存很少超過，也避免被拿去一次掃全市場 */
export const MAX_SYMBOLS = 40;

/** 「2330, 0050,abc」→ ['2330', '0050']，去重、轉大寫、濾掉不合法的代號 */
export function parseSymbols(raw: string | null): string[] {
  if (!raw) return [];
  const symbols = raw
    .split(',')
    .map((symbol) => symbol.trim().toUpperCase())
    .filter(isListableSymbol);
  return [...new Set(symbols)].slice(0, MAX_SYMBOLS);
}

/**
 * 台股現在是不是盤中（台灣時間週一到週五 09:00–13:35）
 *
 * 13:30 收盤後還有幾分鐘在撮合收盤價，多抓 5 分鐘才拿得到正式收盤價。
 * 國定假日不另外判斷：假日 MIS 回的就是上一個交易日的資料，多輪詢幾次也不會算錯。
 */
export function isMarketOpen(now: Date): boolean {
  const taipei = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const day = taipei.getUTCDay();
  if (day === 0 || day === 6) return false;
  const minutes = taipei.getUTCHours() * 60 + taipei.getUTCMinutes();
  return minutes >= 9 * 60 && minutes <= 13 * 60 + 35;
}
