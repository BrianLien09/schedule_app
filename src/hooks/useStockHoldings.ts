import { startTransition, useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  deleteDocument,
  setDocument,
  subscribeToCollectionWithError,
  updateDocument,
} from '@/services/firestoreService';
import { PERSONAL_COLLECTIONS } from '@/services/firestoreCollections';
import { hasWriteAccess } from '@/config/permissions';
import type { StockHolding, StockHoldingInput } from '@/data/expenses';

interface UseStockHoldingsResult {
  holdings: StockHolding[];
  loading: boolean;
  loadError: string | null;
  saveHolding: (input: StockHoldingInput, existing?: StockHolding) => Promise<void>;
  deleteHolding: (id: string) => Promise<void>;
  /** 把即時報價寫回備用股價，只動價格與日期兩個欄位 */
  syncPrice: (id: string, price: number, priceUpdatedAt: string) => Promise<void>;
}

/**
 * 股票庫存 Hook
 *
 * 跟記帳資料分開訂閱：首頁的記帳卡片用不到股票，不用跟著多開一條連線；
 * 股票讀取失敗時也只影響資產頁那一塊，記帳照常可以用。
 */
export function useStockHoldings(): UseStockHoldingsResult {
  const { user } = useAuth();
  const [holdings, setHoldings] = useState<StockHolding[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const canEdit = hasWriteAccess(user?.email);

  // ========== 訂閱 Firestore ==========
  useEffect(() => {
    startTransition(() => {
      setHoldings([]);
      setLoadError(null);
      setLoading(Boolean(user));
    });
    if (!user) return;

    const failed = (): void => {
      setLoadError('股票庫存讀取失敗');
      setLoading(false);
    };
    try {
      return subscribeToCollectionWithError<StockHolding>(user.uid, PERSONAL_COLLECTIONS.stockHoldings, (data) => {
        // 依代號排序，跟券商 App 的庫存列表習慣一致
        setHoldings([...data].sort((a, b) => a.symbol.localeCompare(b.symbol, 'zh-TW', { numeric: true })));
        setLoadError(null);
        setLoading(false);
      }, failed);
    } catch {
      startTransition(failed);
    }
  }, [user]);

  // ========== 新增、編輯、刪除 ==========
  const requireUid = useCallback((): string => {
    if (!user || !canEdit) throw new Error('沒有編輯權限');
    return user.uid;
  }, [user, canEdit]);

  const saveHolding = useCallback(async (input: StockHoldingInput, existing?: StockHolding): Promise<void> => {
    const uid = requireUid();
    const cleaned: StockHoldingInput = {
      ...input,
      symbol: input.symbol.trim().toUpperCase(),
      name: input.name.trim(),
      note: input.note.trim(),
    };
    if (existing) {
      await updateDocument(uid, PERSONAL_COLLECTIONS.stockHoldings, existing.id, { ...cleaned });
      return;
    }
    const id = crypto.randomUUID();
    await setDocument(uid, PERSONAL_COLLECTIONS.stockHoldings, id, { ...cleaned, id, createdAt: Date.now() });
  }, [requireUid]);

  const deleteHolding = useCallback(async (id: string): Promise<void> => {
    await deleteDocument(requireUid(), PERSONAL_COLLECTIONS.stockHoldings, id);
  }, [requireUid]);

  const syncPrice = useCallback(async (id: string, price: number, priceUpdatedAt: string): Promise<void> => {
    await updateDocument(requireUid(), PERSONAL_COLLECTIONS.stockHoldings, id, { price, priceUpdatedAt });
  }, [requireUid]);

  return { holdings, loading, loadError, saveHolding, deleteHolding, syncPrice };
}
