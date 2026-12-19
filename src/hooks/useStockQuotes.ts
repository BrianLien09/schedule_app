import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchQuotes } from '@/services/stockQuoteService';
import type { StockQuote } from '@/utils/stocks';

/** idle：還沒抓或沒有持股；loading：抓取中；ready：有報價；error：Worker 連不上 */
export type QuoteStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface UseStockQuotesResult {
  quotes: Map<string, StockQuote>;
  status: QuoteStatus;
  marketOpen: boolean;
  /** 最近一次成功抓到報價的時間 */
  fetchedAt: Date | null;
  refreshing: boolean;
  refresh: () => void;
}

const EMPTY_QUOTES = new Map<string, StockQuote>();

/** 盤中每 30 秒更新一次；MIS 本身約 5 秒一跳，盯盤看 30 秒已經夠即時，也省 Worker 額度 */
const OPEN_INTERVAL_MS = 30 * 1000;

/**
 * 股票報價（持股＋關注清單共用一次請求）
 *
 * 打開股票或關注分頁（enabled 變成 true）時抓一次；
 * 只有「盤中」而且「分頁停在前景」才每 30 秒自動刷新，收盤後、切到別的分頁或 App 到背景都停。
 * 從背景切回來時立刻補抓一次。抓失敗時保留上一次的報價，畫面不會突然整排變回手動股價。
 */
export function useStockQuotes(symbols: string[], enabled: boolean): UseStockQuotesResult {
  // ========== 狀態 ==========
  const [quotes, setQuotes] = useState<Map<string, StockQuote>>(() => new Map());
  const [status, setStatus] = useState<QuoteStatus>('idle');
  const [marketOpen, setMarketOpen] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [manualTick, setManualTick] = useState(0);
  // 要不要排下一輪看的是「上一次回應」的盤中狀態，用 ref 才不會每次更新都重設計時器
  const marketOpenRef = useRef(false);

  // 陣列每次 render 都是新的，轉成字串當依賴；新增或刪除持股時才會重抓
  const key = [...symbols].sort().join(',');

  // ========== 抓報價與盤中輪詢 ==========
  useEffect(() => {
    if (!enabled || !key) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = (): void => {
      if (timer) clearTimeout(timer);
      timer = null;
      // 收盤後不排下一輪，要看就按更新；隔天開盤後重新打開頁面就會恢復自動刷新
      if (marketOpenRef.current && !document.hidden) timer = setTimeout(() => void run(), OPEN_INTERVAL_MS);
    };

    async function run(): Promise<void> {
      if (document.hidden) return;
      setRefreshing(true);
      setStatus((current) => (current === 'idle' ? 'loading' : current));
      try {
        const result = await fetchQuotes(key.split(','));
        if (cancelled) return;
        marketOpenRef.current = result.marketOpen;
        setQuotes(new Map(result.quotes.map((quote) => [quote.symbol, quote])));
        setMarketOpen(result.marketOpen);
        setFetchedAt(new Date());
        setStatus('ready');
      } catch {
        if (cancelled) return;
        // 已經有報價時，按更新失敗不切成錯誤狀態，繼續顯示上一次的價格
        setStatus((current) => (current === 'ready' ? current : 'error'));
      } finally {
        if (!cancelled) {
          setRefreshing(false);
          schedule();
        }
      }
    }

    // 切到背景時停掉計時器；切回來立刻抓一次，run 結束後會自己判斷要不要繼續排
    const onVisibility = (): void => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
        timer = null;
      } else {
        void run();
      }
    };

    void run();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, key, manualTick]);

  const refresh = useCallback(() => setManualTick((tick) => tick + 1), []);

  // 持股全部刪光時不用清 state，直接回傳空結果；之後再新增持股會重新抓
  if (!key) return { quotes: EMPTY_QUOTES, status: 'idle', marketOpen, fetchedAt: null, refreshing: false, refresh };
  return { quotes, status, marketOpen, fetchedAt, refreshing, refresh };
}
