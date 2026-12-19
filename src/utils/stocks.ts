import { HOLDINGS_GROUP_ID, UNGROUPED_ID, type StockHolding, type StockWatch, type StockWatchGroup } from '@/data/expenses';
import type { StockListEntry, StockQuote } from '../../workers/stock-quote/src/twse';

export type { StockListEntry, StockMarket, StockQuote } from '../../workers/stock-quote/src/twse';

// ========== 代號／名稱自動補全 ==========

/**
 * 依代號或名稱找股票，回傳最像的前幾筆
 *
 * 排序規則跟券商 App 的搜尋一樣：代號完全相同 > 代號開頭相同 > 名稱開頭相同 > 名稱包含 > 代號包含，
 * 同一級再讓代號短的排前面，打「2330」才不會先跳出 2330R 這種特別股。
 */
export function searchStocks(list: StockListEntry[], keyword: string, limit = 8): StockListEntry[] {
  const query = keyword.trim().toUpperCase();
  if (!query) return [];

  const rank = ([symbol, name]: StockListEntry): number => {
    if (symbol === query) return 0;
    if (symbol.startsWith(query)) return 1;
    const upperName = name.toUpperCase();
    if (upperName.startsWith(query)) return 2;
    if (upperName.includes(query)) return 3;
    if (symbol.includes(query)) return 4;
    return -1;
  };

  return list
    .map((entry) => ({ entry, score: rank(entry) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => a.score - b.score
      || a.entry[0].length - b.entry[0].length
      || a.entry[0].localeCompare(b.entry[0]))
    .slice(0, limit)
    .map((item) => item.entry);
}

// ========== 即時報價套進庫存 ==========

/** 有即時報價就用報價的價格與日期，沒有就維持使用者手動填的股價 */
export function applyQuote(holding: StockHolding, quote: StockQuote | undefined): StockHolding {
  if (!quote) return holding;
  return {
    ...holding,
    price: quote.price,
    priceUpdatedAt: quote.date || holding.priceUpdatedAt,
  };
}

/** 今日損益 = 股數 ×（現價 − 昨收），四捨五入到元 */
export function dayProfit(holding: StockHolding, quote: StockQuote | undefined): number {
  if (!quote || quote.prevClose <= 0) return 0;
  return Math.round(holding.shares * quote.change);
}

/**
 * 要不要把報價寫回 Firestore 的股價欄位
 *
 * 寫回去之後，總覽頁的淨資產、Worker 連不上時都能用「最近一次看到的價格」；
 * 報價只在打開股票分頁或按更新時才抓，所以價格有變就寫，不會太頻繁。
 * 報價日期比記錄舊（例如手動填了今天的價）就不蓋掉。
 */
export function needsPriceSync(holding: StockHolding, quote: StockQuote | undefined): boolean {
  if (!quote || !quote.date || quote.date < holding.priceUpdatedAt) return false;
  return quote.date > holding.priceUpdatedAt || quote.price !== holding.price;
}

/** 報價時間的簡短說明：「13:25」或「12/18 收盤」 */
export function quoteTimeLabel(quote: StockQuote, marketOpen: boolean): string {
  const [, month, day] = quote.date.split('-');
  const dateLabel = month && day ? `${Number(month)}/${Number(day)}` : '';
  if (marketOpen && quote.time) return quote.time.slice(0, 5);
  return dateLabel ? `${dateLabel} 收盤` : '收盤價';
}

/** 漲跌加正負號，保留報價原本的小數位：+35／-0.06 */
export function signedChange(change: number): string {
  const text = Number(change.toFixed(2)).toString();
  return change > 0 ? `+${text}` : text;
}

// ========== 視覺化輔助 ==========

/** 股數換成「2 張 300 股」，零股族看得懂，整張的也不會寫成 2000 股 */
export function sharesLabel(shares: number): string {
  const lots = Math.floor(shares / 1000);
  const odd = shares % 1000;
  if (lots === 0) return `${odd.toLocaleString('zh-TW')} 股`;
  return odd === 0 ? `${lots.toLocaleString('zh-TW')} 張` : `${lots.toLocaleString('zh-TW')} 張 ${odd} 股`;
}

/** 股價顯示：千分位，最多兩位小數（2,125／26.5） */
export function formatPrice(price: number): string {
  return price.toLocaleString('zh-TW', { maximumFractionDigits: 2 });
}

export interface PriceTrack {
  /** 成交均價在軌道上的位置 0～1 */
  costAt: number;
  /** 現價在軌道上的位置 0～1 */
  priceAt: number;
}

/**
 * 「成交均價 → 現價」軌道上兩個點的位置
 *
 * 兩端各留 12% 空白，點不會貼在邊緣被圓角切掉；
 * 兩個價格一樣時都放中間，不會因為分母是 0 算出 NaN。
 */
export function priceTrack(avgCost: number, price: number): PriceTrack {
  const low = Math.min(avgCost, price);
  const span = Math.max(avgCost, price) - low;
  if (span <= 0) return { costAt: 0.5, priceAt: 0.5 };
  const place = (value: number): number => 0.12 + ((value - low) / span) * 0.76;
  return { costAt: place(avgCost), priceAt: place(price) };
}

/**
 * 現價落在今日最低到最高之間的哪裡（0 = 最低、1 = 最高）
 *
 * 還沒開盤或沒成交時開高低是 null，回傳 null 讓畫面不畫區間；高低相同（一字線）放中間。
 */
export function dayRangePosition(quote: StockQuote): number | null {
  if (quote.high === null || quote.low === null) return null;
  const span = quote.high - quote.low;
  if (span <= 0) return 0.5;
  return Math.min(1, Math.max(0, (quote.price - quote.low) / span));
}

/** 現價距離目標價多少比例：正數代表還比目標高，0.05 = 還要再跌 5% 才到 */
export function targetGap(price: number, target: number): number | null {
  if (target <= 0 || price <= 0) return null;
  return (price - target) / target;
}

// ========== 關注清單分組 ==========

/** 關注清單的一張卡：可能來自關注文件，也可能只是持股（還沒存過關注） */
export interface WatchItem {
  /** React key：有文件用文件 id，只是持股就用「持股-代號」 */
  key: string;
  symbol: string;
  name: string;
  /** 對應的關注文件；持股還沒設過目標價時是 null */
  watch: StockWatch | null;
  owned: boolean;
}

export interface WatchSection {
  /** 群組 id；庫存、未分組用保留值 */
  id: string;
  name: string;
  items: WatchItem[];
}

/**
 * 把持股、關注文件、自訂群組整理成一段一段
 *
 * 順序：庫存 → 自訂群組（依設定順序）→ 未分組。
 * - 持股一定出現在「庫存」，有同代號的關注文件就帶上它的目標價。
 * - 群組被刪掉、或持股已經賣掉的 holdings 文件，都退回「未分組」，資料不會憑空消失。
 * - 庫存與未分組沒有東西時不顯示；自訂群組就算是空的也顯示，才看得到剛建好的群組。
 */
export function buildWatchSections(
  holdings: { symbol: string; name: string }[],
  watchlist: StockWatch[],
  groups: StockWatchGroup[],
): WatchSection[] {
  const heldSymbols = new Set(holdings.map((holding) => holding.symbol));
  const groupIds = new Set(groups.map((group) => group.id));
  const toItem = (watch: StockWatch): WatchItem => ({
    key: watch.id,
    symbol: watch.symbol,
    name: watch.name,
    watch,
    owned: heldSymbols.has(watch.symbol),
  });

  // ========== 庫存：每個持股代號一張，同一檔分好幾筆買的只出現一次 ==========
  const holdingItems: WatchItem[] = [];
  for (const holding of holdings) {
    if (holdingItems.some((item) => item.symbol === holding.symbol)) continue;
    // 優先找「只放庫存」的那筆；持股被放進其他群組時，也用那筆的目標價，兩邊看到的設定才一致
    const watch = watchlist.find((item) => item.groupId === HOLDINGS_GROUP_ID && item.symbol === holding.symbol)
      ?? watchlist.find((item) => item.symbol === holding.symbol)
      ?? null;
    holdingItems.push({ key: watch?.id ?? `holding-${holding.symbol}`, symbol: holding.symbol, name: holding.name, watch, owned: true });
  }

  // ========== 自訂群組與未分組 ==========
  const isUngrouped = (watch: StockWatch): boolean => {
    if (watch.groupId === HOLDINGS_GROUP_ID) return !heldSymbols.has(watch.symbol);
    return !groupIds.has(watch.groupId);
  };

  const sections: WatchSection[] = [];
  if (holdingItems.length > 0) sections.push({ id: HOLDINGS_GROUP_ID, name: '庫存', items: holdingItems });
  for (const group of groups) {
    sections.push({ id: group.id, name: group.name, items: watchlist.filter((watch) => watch.groupId === group.id).map(toItem) });
  }
  const ungrouped = watchlist.filter(isUngrouped).map(toItem);
  if (ungrouped.length > 0) sections.push({ id: UNGROUPED_ID, name: '未分組', items: ungrouped });
  return sections;
}

/** 群組名稱檢查：不能空白、不能跟保留名稱或其他群組重複 */
export function validateGroupName(name: string, groups: StockWatchGroup[], selfId?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return '群組名稱不能空白';
  if (trimmed.length > 10) return '群組名稱最多 10 個字';
  if (trimmed === '庫存' || trimmed === '未分組' || trimmed === '全部') return `「${trimmed}」是內建的分類名稱，換一個吧`;
  if (groups.some((group) => group.id !== selfId && group.name === trimmed)) return `已經有「${trimmed}」群組了`;
  return null;
}
