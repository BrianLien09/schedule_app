import { HOLDINGS_GROUP_ID, UNGROUPED_ID, type StockHolding, type StockWatch, type StockWatchGroup } from '@/data/expenses';
import { localDateKey } from '@/utils/agenda';
import { shortDateLabel } from '@/utils/expenses';
import type { StockListEntry, StockQuote } from '../../workers/stock-quote/src/twse';
import type { ChartPoint, ChartRange } from '../../workers/stock-quote/src/yahoo';

export type { StockListEntry, StockMarket, StockQuote } from '../../workers/stock-quote/src/twse';
export type { ChartPoint, ChartRange, SparkLine, StockChart, StockValuation } from '../../workers/stock-quote/src/yahoo';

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

/** 台股收盤時間（分鐘數與顯示文字）；冷門股最後成交可能更早，所以不用個股的成交時間 */
const CLOSE_MINUTES = 13 * 60 + 30;
const CLOSE_TIME = '13:30';
const BEFORE_OPEN_LABEL = '前次收盤價';

/** 「12/18（五）13:30 收盤」；今天還沒收盤（開盤前）時不能這樣寫，改說是前一次的收盤價 */
function closeLabel(date: string, now: Date): string {
  if (!date) return '收盤價';
  const beforeClose = date === localDateKey(now) && now.getHours() * 60 + now.getMinutes() < CLOSE_MINUTES;
  return beforeClose ? BEFORE_OPEN_LABEL : `${shortDateLabel(date)}${CLOSE_TIME} 收盤`;
}

/** 報價時間的簡短說明：「13:25」或「12/18（五）13:30 收盤」 */
export function quoteTimeLabel(quote: StockQuote, marketOpen: boolean, now = new Date()): string {
  if (marketOpen && quote.time) return quote.time.slice(0, 5);
  return closeLabel(quote.date, now);
}

/**
 * 股票頁上方的報價狀態
 *
 * 盤中寫最近一次更新的日期與時間；收盤後寫是哪一天收的盤，放假幾天後打開也不會誤會是今天的價格。
 */
export function marketStatusLabel(quotes: StockQuote[], marketOpen: boolean, fetchedAt: Date | null, now = new Date()): string {
  if (marketOpen) {
    if (!fetchedAt) return '盤中';
    const time = fetchedAt.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    return `盤中・${shortDateLabel(localDateKey(fetchedAt))}${time} 更新`;
  }
  // 停牌的股票日期會停在很久以前，取最新的那天才是大盤的收盤日
  const latest = quotes.reduce((date, quote) => (quote.date > date ? quote.date : date), '');
  const label = closeLabel(latest, now);
  return label === BEFORE_OPEN_LABEL ? `尚未開盤・顯示${label}` : label;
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

// ========== 走勢圖幾何 ==========

export interface ChartDomain {
  min: number;
  max: number;
}

/**
 * 走勢圖的縱軸範圍：資料最高最低，再把昨收、目標價這些參考線也包進來，上下各留 8% 空白
 *
 * 參考線離現價太遠時（例如目標價只有現價的一半）硬包進來會把曲線壓扁，
 * 所以只納入離資料範圍不超過「一個資料高度」的參考值（曲線最多被壓到一半高），太遠的就不畫。
 */
export function chartDomain(values: number[], references: (number | null)[]): ChartDomain {
  if (values.length === 0) return { min: 0, max: 1 };
  let min = Math.min(...values);
  let max = Math.max(...values);
  const span = Math.max(max - min, max * 0.002);
  for (const reference of references) {
    if (reference === null || reference <= 0) continue;
    if (reference >= min - span && reference <= max + span) {
      min = Math.min(min, reference);
      max = Math.max(max, reference);
    }
  }
  // 一整天都同一個價（一字線）時 span 會是 0，給一點高度才畫得出線
  const padding = Math.max(max - min, max * 0.004) * 0.08;
  return { min: min - padding, max: max + padding };
}

/** 價格換成 0～1 的高度位置（0 在最下面） */
export function yRatio(value: number, domain: ChartDomain): number {
  const span = domain.max - domain.min;
  return span > 0 ? (value - domain.min) / span : 0.5;
}

/** 台股一天 09:00～13:30，5 分鐘一根共 54 根；當日線用這個當橫軸總長，盤中只畫到一半就看得出進度 */
export const INTRADAY_SLOTS = 54;

/** 第 index 個點的 x 座標；slots 比資料多時線只畫到中間 */
export function pointX(index: number, count: number, width: number, slots = count): number {
  const total = Math.max(slots, count);
  return total > 1 ? (index / (total - 1)) * width : 0;
}

/**
 * 收盤價序列 → SVG path（座標系 width × height，y 往下）
 *
 * 只有一個點時畫成一小段水平線，不然 path 只有 M 沒有 L 什麼都看不到。
 */
export function linePath(values: number[], domain: ChartDomain, width: number, height: number, slots?: number): string {
  if (values.length === 0) return '';
  const points = values.map((value, index) => {
    const x = pointX(index, values.length, width, slots);
    const y = height - yRatio(value, domain) * height;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  if (values.length === 1) points.push(`${(width / 40).toFixed(2)},${points[0].split(',')[1]}`);
  return `M${points.join('L')}`;
}

export interface PriceTick {
  value: number;
  label: string;
}

/**
 * 縱軸刻度：挑 1、2、2.5、5 開頭的好讀間距，不會出現 91.37 這種數字
 *
 * 小數位數跟著間距走，整排標籤才會對齊（91.0、91.5，不是 91、91.5）。
 */
export function priceTicks(domain: ChartDomain, target = 4): PriceTick[] {
  const span = domain.max - domain.min;
  if (span <= 0) return [];
  const rough = span / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5].find((unit) => unit * power >= rough) ?? 10) * power;
  const digits = [0, 1, 2].find((count) => Math.abs(step * 10 ** count - Math.round(step * 10 ** count)) < 1e-6) ?? 3;

  const ticks: PriceTick[] = [];
  for (let index = Math.ceil(domain.min / step); index * step <= domain.max; index += 1) {
    const value = Number((index * step).toFixed(4));
    ticks.push({
      value,
      label: value.toLocaleString('zh-TW', { minimumFractionDigits: digits, maximumFractionDigits: digits }),
    });
  }
  return ticks;
}

export interface TimeTick {
  /** 對應第幾個點，用 pointX 換算位置 */
  index: number;
  label: string;
}

/** 橫軸最多放幾個標籤，再多手機上會疊在一起 */
const MAX_TIME_TICKS = 6;

/**
 * 橫軸刻度：1 日標整點、5 日標每天開始、1 月平均取幾天、更長的標每月開始
 *
 * 有給 slots（盤中）時整點位置是固定的，還沒走到的時間也會先標出來。
 */
export function timeTicks(points: ChartPoint[], range: ChartRange, slots?: number): TimeTick[] {
  // 台灣沒有日光節約時間，直接加 8 小時再讀 UTC 欄位，不受使用者電腦時區影響
  const dates = points.map(([seconds]) => new Date((seconds + 8 * 3600) * 1000));
  const dayLabel = (date: Date): string => `${date.getUTCMonth() + 1}/${date.getUTCDate()}`;

  if (range === '1d') {
    return [9, 10, 11, 12, 13].flatMap((hour): TimeTick[] => {
      const index = slots ? (hour - 9) * 12 : dates.findIndex((date) => date.getUTCHours() >= hour);
      return index >= 0 ? [{ index, label: `${String(hour).padStart(2, '0')}:00` }] : [];
    });
  }

  if (range === '1mo') {
    const step = Math.max(Math.ceil(dates.length / 5), 1);
    return dates.flatMap((date, index) => (index % step === 0 ? [{ index, label: dayLabel(date) }] : []));
  }

  const ticks = dates.flatMap((date, index): TimeTick[] => {
    const previous = dates[index - 1];
    if (range === '5d') {
      return !previous || previous.getUTCDate() !== date.getUTCDate() ? [{ index, label: dayLabel(date) }] : [];
    }
    // 第一個點通常在月中，標成那個月會誤會，所以只標真的換月的地方
    return previous && previous.getUTCMonth() !== date.getUTCMonth()
      ? [{ index, label: `${date.getUTCMonth() + 1}月` }]
      : [];
  });
  const step = Math.ceil(ticks.length / MAX_TIME_TICKS);
  return ticks.filter((_, index) => index % step === 0);
}

/** 線下方的漸層填色區域：沿著線走完，從最後一個點垂直落到底部再折回起點封口 */
export function areaPath(values: number[], domain: ChartDomain, width: number, height: number, slots?: number): string {
  const line = linePath(values, domain, width, height, slots);
  if (!line) return '';
  const lastX = values.length === 1 ? width / 40 : pointX(values.length - 1, values.length, width, slots);
  return `${line}L${lastX.toFixed(2)},${height}L0,${height}Z`;
}

/** 成交量「張」加千分位；破萬張改用「萬張」，手機上才放得下 */
export function formatVolume(lots: number): string {
  if (lots >= 10000) return `${(lots / 10000).toLocaleString('zh-TW', { maximumFractionDigits: 1 })} 萬張`;
  return `${lots.toLocaleString('zh-TW')} 張`;
}
