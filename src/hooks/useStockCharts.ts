import { useEffect, useEffectEvent, useState } from 'react';
import { fetchChart, fetchSparks } from '@/services/stockQuoteService';
import type { ChartRange, SparkLine, StockChart, StockMarket } from '@/utils/stocks';

// ========== 共用：只在前景＋盤中排下一輪 ==========

/**
 * 抓一次資料；alive() 變成 false 代表條件已經換了（切區間、換股票），結果要丟掉。
 * 回傳 true 代表還要繼續輪詢（盤中）。
 */
type RefreshRun = (alive: () => boolean) => Promise<boolean>;

/**
 * 依「這次抓完後是不是盤中」決定要不要排下一輪
 *
 * 走勢圖不像報價那麼需要即時，所以間隔拉長；收盤後畫面上的線不會再變，就不再打 Worker。
 * run 包成 effect event，裡面讀到的永遠是最新的 props，又不會因為 props 變了重設計時器。
 */
function useVisibleRefresh(run: RefreshRun, deps: string, enabled: boolean, intervalMs: number): void {
  const onRun = useEffectEvent(run);

  useEffect(() => {
    if (!enabled || !deps) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async (): Promise<void> => {
      if (document.hidden) return;
      const keepPolling = await onRun(() => !cancelled);
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = keepPolling && !document.hidden ? setTimeout(() => void tick(), intervalMs) : null;
    };

    // 切到背景停掉計時器，切回來補抓一次
    const onVisibility = (): void => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
        timer = null;
      } else {
        void tick();
      }
    };

    void tick();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [deps, enabled, intervalMs]);
}

// ========== 關注卡片的當日小走勢 ==========

/** 小走勢圖 5 分鐘一根，盤中 2 分鐘刷新一次就跟得上，也不會吃太多 Worker 額度 */
const SPARK_INTERVAL_MS = 2 * 60 * 1000;

/**
 * 關注清單全部股票的當日走勢，一次請求拿完
 *
 * items 要帶市場別（上市 .TW／上櫃 .TWO），所以得等報價回來才知道；
 * 還沒拿到市場別的代號先不查，報價回來後 key 變了會自動重抓。
 */
export function useStockSparks(
  items: [string, StockMarket][],
  enabled: boolean,
  marketOpen: boolean,
): Map<string, SparkLine> {
  const [sparks, setSparks] = useState<Map<string, SparkLine>>(() => new Map());
  const key = items.map(([symbol, market]) => `${symbol}:${market}`).sort().join(',');

  // 盤中狀態也放進依賴：早上開盤時報價先翻成盤中，這裡跟著重新開始輪詢
  useVisibleRefresh(async (alive) => {
    try {
      const list = await fetchSparks(items);
      if (alive()) setSparks(new Map(list.map((spark) => [spark.symbol, spark])));
    } catch {
      // 抓不到就保留上一次的線；卡片沒有線時只是少一張圖，其他資訊照常
    }
    return marketOpen;
  }, key && `${key}|${marketOpen}`, enabled, SPARK_INTERVAL_MS);

  return sparks;
}

// ========== 個股詳情的走勢圖 ==========

/** 當日線 5 分鐘一根，盤中 1 分鐘刷新；其他區間是日線或 15 分鐘線，打開時抓一次就好 */
const CHART_INTERVAL_MS = 60 * 1000;

export type ChartStatus = 'loading' | 'ready' | 'error';

export interface UseStockChartResult {
  chart: StockChart | null;
  status: ChartStatus;
}

/**
 * 單檔走勢圖，切換區間時重抓
 *
 * 切區間時先保留舊圖（狀態是 loading），新資料回來再換，圖表不會整個閃一下變空白。
 */
export function useStockChart(
  symbol: string,
  market: StockMarket | null,
  range: ChartRange,
  marketOpen: boolean,
): UseStockChartResult {
  const [chart, setChart] = useState<StockChart | null>(null);
  const [status, setStatus] = useState<ChartStatus>('loading');
  const key = market ? `${symbol}:${market}:${range}` : '';

  useVisibleRefresh(async (alive) => {
    if (!market) return false;
    setStatus('loading');
    try {
      const result = await fetchChart(symbol, market, range);
      // 連點區間時舊請求比較晚回來，不能蓋掉新區間的圖
      if (!alive()) return false;
      setChart(result);
      setStatus('ready');
    } catch {
      if (!alive()) return false;
      setStatus('error');
    }
    return range === '1d' && marketOpen;
  }, key && `${key}|${marketOpen}`, Boolean(key), CHART_INTERVAL_MS);

  return { chart, status };
}
