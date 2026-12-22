import { useEffect, useRef } from 'react';
import type { StockHolding } from '@/data/expenses';
import { needsPriceSync, type StockQuote } from '@/utils/stocks';

/**
 * 把即時報價寫回每檔持股的備用股價
 *
 * Worker 之後連不上時，市值才不會停在很久以前的價格；股票頁與資產頁都會抓報價，所以抽成共用。
 */
export function useHoldingPriceSync(
  holdings: StockHolding[],
  quotes: Map<string, StockQuote>,
  canEdit: boolean,
  syncPrice: (id: string, price: number, priceUpdatedAt: string) => Promise<void>,
): void {
  const syncedRef = useRef(new Set<string>());

  useEffect(() => {
    if (!canEdit) return;
    for (const holding of holdings) {
      const quote = quotes.get(holding.symbol);
      if (!quote || !needsPriceSync(holding, quote)) continue;
      // 同一個價格只送一次，避免 Firestore 回寫觸發重新渲染時又送一次
      const syncKey = `${holding.id}:${quote.date}:${quote.price}`;
      if (syncedRef.current.has(syncKey)) continue;
      syncedRef.current.add(syncKey);
      syncPrice(holding.id, quote.price, quote.date).catch(() => syncedRef.current.delete(syncKey));
    }
  }, [canEdit, holdings, quotes, syncPrice]);
}
