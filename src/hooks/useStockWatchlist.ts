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
import { UNGROUPED_ID, type StockWatch, type StockWatchInput } from '@/data/expenses';

interface UseStockWatchlistResult {
  watchlist: StockWatch[];
  loading: boolean;
  loadError: string | null;
  saveWatch: (input: StockWatchInput, existing?: StockWatch) => Promise<void>;
  deleteWatch: (id: string) => Promise<void>;
  /** 群組被刪掉時，把裡面的股票一次搬到別的群組 */
  moveToGroup: (ids: string[], groupId: string) => Promise<void>;
}

/**
 * 關注清單 Hook
 *
 * 寫法跟 useStockHoldings 一樣獨立訂閱：關注清單讀取失敗時，持股與記帳照常可以用。
 */
export function useStockWatchlist(): UseStockWatchlistResult {
  const { user } = useAuth();
  const [watchlist, setWatchlist] = useState<StockWatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const canEdit = hasWriteAccess(user?.email);

  // ========== 訂閱 Firestore ==========
  useEffect(() => {
    startTransition(() => {
      setWatchlist([]);
      setLoadError(null);
      setLoading(Boolean(user));
    });
    if (!user) return;

    const failed = (): void => {
      setLoadError('關注清單讀取失敗');
      setLoading(false);
    };
    try {
      return subscribeToCollectionWithError<StockWatch>(user.uid, PERSONAL_COLLECTIONS.stockWatchlist, (data) => {
        // 依加入順序排，剛加的排最後，跟手機自選股 App 的習慣一樣；
        // 有群組功能之前存的資料沒有 groupId，補成未分組
        setWatchlist(
          data
            .map((item) => ({ ...item, groupId: item.groupId ?? UNGROUPED_ID }))
            .sort((a, b) => a.createdAt - b.createdAt),
        );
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

  const saveWatch = useCallback(async (input: StockWatchInput, existing?: StockWatch): Promise<void> => {
    const uid = requireUid();
    const cleaned: StockWatchInput = {
      ...input,
      symbol: input.symbol.trim().toUpperCase(),
      name: input.name.trim(),
      note: input.note.trim(),
    };
    if (existing) {
      await updateDocument(uid, PERSONAL_COLLECTIONS.stockWatchlist, existing.id, { ...cleaned });
      return;
    }
    const id = crypto.randomUUID();
    await setDocument(uid, PERSONAL_COLLECTIONS.stockWatchlist, id, { ...cleaned, id, createdAt: Date.now() });
  }, [requireUid]);

  const deleteWatch = useCallback(async (id: string): Promise<void> => {
    await deleteDocument(requireUid(), PERSONAL_COLLECTIONS.stockWatchlist, id);
  }, [requireUid]);

  const moveToGroup = useCallback(async (ids: string[], groupId: string): Promise<void> => {
    const uid = requireUid();
    await Promise.all(ids.map((id) => updateDocument(uid, PERSONAL_COLLECTIONS.stockWatchlist, id, { groupId })));
  }, [requireUid]);

  return { watchlist, loading, loadError, saveWatch, deleteWatch, moveToGroup };
}
