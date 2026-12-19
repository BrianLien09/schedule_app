/**
 * Yahoo Finance 圖表資料的解析
 *
 * 證交所 MIS 只有「現在」的報價，沒有一整天的走勢；免費又不用金鑰、上市上櫃都有的歷史走勢，
 * 目前只有 Yahoo 的 chart／spark API。這是非官方 API，所以 Worker 抓失敗時前端只是不畫曲線，報價照常。
 * 跟 twse.ts 一樣只放純函式，schedule-app 的測試可以直接 import。
 */

import type { StockMarket } from './twse';

// ========== 對外的資料格式 ==========

/** 走勢圖可以選的區間 */
export type ChartRange = '1d' | '5d' | '1mo' | '6mo' | '1y';

/**
 * 每個區間抓多細的 K 棒
 *
 * 點數控制在 50～250 之間：太少曲線會折得很硬，太多手機畫起來吃力也沒必要。
 */
export const CHART_INTERVALS: Record<ChartRange, string> = {
  '1d': '5m',
  '5d': '15m',
  '1mo': '1d',
  '6mo': '1d',
  '1y': '1d',
};

export function isChartRange(value: string | null): value is ChartRange {
  return value !== null && value in CHART_INTERVALS;
}

/** 走勢圖的一個點：[時間（秒）, 收盤價]，用陣列比物件省一半流量 */
export type ChartPoint = [number, number];

export interface StockValuation {
  /** 本益比；虧損公司沒有本益比時是 null */
  pe: number | null;
  /** 殖利率（%） */
  dividendYield: number | null;
  /** 股價淨值比 */
  pb: number | null;
  /** 資料日期 YYYY-MM-DD */
  date: string;
}

export interface StockChart {
  symbol: string;
  range: ChartRange;
  points: ChartPoint[];
  /** 這個區間開始前一天的收盤；1 日圖拿來畫昨收基準線 */
  prevClose: number | null;
  high52: number | null;
  low52: number | null;
  /** 本益比、殖利率、淨值比；ETF 沒有這些資料時是 null */
  valuation: StockValuation | null;
}

/** 關注卡片上的小走勢：只要當天的收盤價序列 */
export interface SparkLine {
  symbol: string;
  closes: number[];
  prevClose: number | null;
}

// ========== Yahoo 回傳格式（只列有用到的欄位） ==========

export interface YahooChartResult {
  meta: {
    symbol: string;
    chartPreviousClose?: number;
    previousClose?: number;
    fiftyTwoWeekHigh?: number;
    fiftyTwoWeekLow?: number;
  };
  timestamp?: number[];
  indicators: {
    quote: { close?: (number | null)[] }[];
  };
}

export interface YahooChartResponse {
  chart: { result: YahooChartResult[] | null };
}

export interface YahooSparkResponse {
  spark: { result: { symbol: string; response: YahooChartResult[] }[] | null };
}

// ========== 解析 ==========

/** 2330 + tse → 2330.TW；6488 + otc → 6488.TWO */
export function yahooSymbol(symbol: string, market: StockMarket): string {
  return `${symbol}.${market === 'otc' ? 'TWO' : 'TW'}`;
}

/** 6488.TWO → 6488 */
export function fromYahooSymbol(symbol: string): string {
  return symbol.replace(/\.TWO?$/, '');
}

function finiteOrNull(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 浮點數修到兩位小數，Yahoo 會回 2124.999999 這種值 */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 時間與收盤價配對成點
 *
 * 盤中暫停交易、或剛開盤還沒成交的那幾分鐘，收盤價會是 null，直接跳過，
 * 不補成 0，曲線才不會突然掉到谷底。
 */
export function toPoints(result: YahooChartResult): ChartPoint[] {
  const times = result.timestamp ?? [];
  const closes = result.indicators.quote[0]?.close ?? [];
  const points: ChartPoint[] = [];
  times.forEach((time, index) => {
    const close = closes[index];
    if (typeof close === 'number' && Number.isFinite(close) && close > 0) points.push([time, round2(close)]);
  });
  return points;
}

export function parseChart(
  symbol: string,
  range: ChartRange,
  response: YahooChartResponse,
  valuation: StockValuation | null,
): StockChart | null {
  const result = response.chart.result?.[0];
  if (!result) return null;
  return {
    symbol,
    range,
    points: toPoints(result),
    prevClose: finiteOrNull(result.meta.chartPreviousClose ?? result.meta.previousClose),
    high52: finiteOrNull(result.meta.fiftyTwoWeekHigh),
    low52: finiteOrNull(result.meta.fiftyTwoWeekLow),
    valuation,
  };
}

export function parseSpark(response: YahooSparkResponse): SparkLine[] {
  return (response.spark.result ?? []).flatMap((item) => {
    const result = item.response[0];
    if (!result) return [];
    return [{
      symbol: fromYahooSymbol(item.symbol),
      closes: toPoints(result).map(([, close]) => close),
      prevClose: finiteOrNull(result.meta.chartPreviousClose ?? result.meta.previousClose),
    }];
  });
}

/** 「2330:tse,6488:otc」→ [['2330','tse'], ['6488','otc']]；市場不是 tse／otc 的丟掉 */
export function parseMarketSymbols(raw: string | null, max: number): [string, StockMarket][] {
  if (!raw) return [];
  const pairs = raw.split(',').flatMap((part): [string, StockMarket][] => {
    const [symbol, market] = part.trim().split(':');
    if (!symbol || (market !== 'tse' && market !== 'otc')) return [];
    return [[symbol.toUpperCase(), market]];
  });
  const seen = new Set<string>();
  return pairs.filter(([symbol]) => !seen.has(symbol) && seen.add(symbol)).slice(0, max);
}

// ========== 本益比、殖利率、淨值比 ==========

/** 證交所 openapi「BWIBBU_ALL」的一筆 */
export interface TwseValuationRow {
  Code: string;
  PEratio: string;
  DividendYield: string;
  PBratio: string;
  Date: string;
}

/** 「-」「」「0.00」都視為沒有資料：本益比 0 通常代表虧損，不是真的 0 倍 */
function ratio(text: string | undefined): number | null {
  const value = Number((text ?? '').trim());
  return (text ?? '').trim() !== '' && Number.isFinite(value) && value > 0 ? value : null;
}

/** 民國年日期 1151218 → 2026-12-18（跟 twse.ts 的 rocDateToKey 一樣，避免兩個檔案互相依賴） */
function rocDate(roc: string): string {
  const match = /^(\d{2,3})(\d{2})(\d{2})$/.exec(roc.trim());
  return match ? `${Number(match[1]) + 1911}-${match[2]}-${match[3]}` : '';
}

/** 證交所本益比整包 → 代號對應表 */
export function normalizeValuations(twse: TwseValuationRow[]): Map<string, StockValuation> {
  return new Map(twse.map((row) => [row.Code, {
    pe: ratio(row.PEratio),
    dividendYield: ratio(row.DividendYield),
    pb: ratio(row.PBratio),
    date: rocDate(row.Date),
  }]));
}
