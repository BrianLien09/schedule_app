/**
 * FinMind：上櫃股票清單與上櫃本益比
 *
 * 櫃買中心的 openapi 擋掉 Cloudflare 的 IP（一直轉址到錯誤頁），所以上櫃資料全部改從 FinMind 拿。
 * FinMind 免費版只能一檔一檔查本益比，所以清單是整包抓、估值是打開個股詳情時才查那一檔。
 */
import { isListableSymbol, type StockListEntry } from './twse';
import type { StockValuation } from './yahoo';

// ========== 回傳格式（只列有用到的欄位） ==========

export interface FinmindResponse<T> {
  status: number;
  msg: string;
  data?: T[];
}

/** TaiwanStockInfo 的一筆；同一檔可能有新舊兩筆（產業別改過），date 是那筆資料的更新日 */
export interface FinmindInfoRow {
  stock_id: string;
  stock_name: string;
  type: string;
  industry_category: string;
  date: string;
}

/** TaiwanStockPER 的一筆，一天一筆 */
export interface FinmindPerRow {
  date: string;
  stock_id: string;
  dividend_yield: number;
  PER: number;
  PBR: number;
}

// ========== 解析 ==========

/** 清單裡最新日期往前推這麼多天內的資料才算「還在交易」，更舊的是已下櫃或舊的重複資料 */
const STALE_DAYS = 14;

/**
 * 上櫃股票清單：只留 type = tpex、代號是股票或 ETF 的，同代號保留日期最新的那筆
 *
 * 已經下櫃的股票只剩一筆很舊的資料，用「比全體最新日期早兩週以上」濾掉。
 */
export function normalizeFinmindOtc(rows: FinmindInfoRow[]): StockListEntry[] {
  const latest = new Map<string, FinmindInfoRow>();
  let maxDate = '';
  for (const row of rows) {
    if (row.type !== 'tpex' || !isListableSymbol(row.stock_id)) continue;
    if (row.date > maxDate) maxDate = row.date;
    const current = latest.get(row.stock_id);
    if (!current || row.date > current.date) latest.set(row.stock_id, row);
  }
  if (!maxDate) return [];

  const cutoff = new Date(`${maxDate}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - STALE_DAYS);
  const cutoffKey = cutoff.toISOString().slice(0, 10);

  return [...latest.values()]
    .filter((row) => row.date >= cutoffKey)
    .map((row): StockListEntry => [row.stock_id, row.stock_name.trim(), 'otc']);
}

/** 0 或負數視為沒有資料：本益比 0 代表虧損，不是真的 0 倍 */
function positiveOrNull(value: number): number | null {
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** 取最近一個交易日的本益比、殖利率、淨值比；查詢區間內沒資料（ETF）時回 null */
export function latestFinmindPer(rows: FinmindPerRow[]): StockValuation | null {
  const last = [...rows].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (!last) return null;
  const valuation = {
    pe: positiveOrNull(last.PER),
    dividendYield: positiveOrNull(last.dividend_yield),
    pb: positiveOrNull(last.PBR),
    date: last.date,
  };
  return valuation.pe === null && valuation.dividendYield === null && valuation.pb === null ? null : valuation;
}
