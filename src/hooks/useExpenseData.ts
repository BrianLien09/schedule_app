import { startTransition, useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  deleteDocument,
  setDocument,
  subscribeToCollectionWithError,
  updateDocument,
} from '@/services/firestoreService';
import { PERSONAL_COLLECTIONS, type PersonalCollectionName } from '@/services/firestoreCollections';
import { hasWriteAccess } from '@/config/permissions';
import {
  DEFAULT_EXPENSE_SETTINGS,
  EXPENSE_SETTINGS_DOC_ID,
  type ExpenseAccount,
  type ExpenseAccountInput,
  type ExpenseRecord,
  type ExpenseRecordInput,
  type ExpenseSettings,
} from '@/data/expenses';

/** 設定文件存的欄位都可能缺（舊版本或手動刪過），讀進來時逐一補預設值 */
type StoredSettings = Partial<ExpenseSettings> & { id: string };

interface UseExpenseDataResult {
  records: ExpenseRecord[];
  accounts: ExpenseAccount[];
  settings: ExpenseSettings;
  loading: boolean;
  loadError: string | null;
  canEdit: boolean;
  /** 回傳新紀錄的 id，畫面用來替剛記的那一筆加進場動畫 */
  addRecord: (input: ExpenseRecordInput) => Promise<string>;
  updateRecord: (id: string, input: ExpenseRecordInput) => Promise<void>;
  deleteRecord: (id: string) => Promise<void>;
  saveAccount: (input: ExpenseAccountInput, existing?: ExpenseAccount) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  togglePaidStatement: (account: ExpenseAccount, statementDate: string) => Promise<void>;
  saveSettings: (patch: Partial<ExpenseSettings>) => Promise<void>;
}

/**
 * 記帳資料 Hook
 *
 * 收支、帳戶、設定都放在 /users/{uid}/ 個人路徑，即時訂閱三個 collection。
 * 全部都回來（成功或失敗）才結束 loading，避免先畫出空帳戶又跳出來。
 */
export function useExpenseData(): UseExpenseDataResult {
  const { user } = useAuth();
  const [records, setRecords] = useState<ExpenseRecord[]>([]);
  const [accounts, setAccounts] = useState<ExpenseAccount[]>([]);
  const [settings, setSettings] = useState<ExpenseSettings>(DEFAULT_EXPENSE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const canEdit = hasWriteAccess(user?.email);

  // ========== 訂閱 Firestore ==========
  // 寫法跟 useAllowanceData 一致：個別 collection 失敗只標記那一塊，另一塊照常顯示
  useEffect(() => {
    if (!user) {
      startTransition(() => {
        setRecords([]);
        setAccounts([]);
        setSettings(DEFAULT_EXPENSE_SETTINGS);
        setLoadErrors({});
        setLoading(false);
      });
      return;
    }

    startTransition(() => {
      setLoading(true);
      setLoadErrors({});
    });

    const settled = new Set<string>();
    const subscriptions: Array<() => void> = [];
    const subscribe = <T,>(
      collection: PersonalCollectionName,
      label: string,
      callback: (data: T[]) => void,
    ): void => {
      const finish = (): void => {
        settled.add(collection);
        if (settled.size === 3) setLoading(false);
      };
      const failed = (): void => {
        setLoadErrors((previous) => ({ ...previous, [collection]: `${label}讀取失敗` }));
        finish();
      };
      try {
        subscriptions.push(subscribeToCollectionWithError<T>(user.uid, collection, (data) => {
          setLoadErrors((previous) => {
            const next = { ...previous };
            delete next[collection];
            return next;
          });
          callback(data);
          finish();
        }, failed));
      } catch {
        startTransition(failed);
      }
    };

    subscribe<ExpenseRecord>(PERSONAL_COLLECTIONS.expenseRecords, '記帳紀錄', setRecords);
    subscribe<ExpenseAccount>(PERSONAL_COLLECTIONS.expenseAccounts, '帳戶', (data) => {
      // 舊文件可能缺 paidStatements，補成空陣列，畫面就不用到處判斷
      const normalized = data.map((account) => ({ ...account, paidStatements: account.paidStatements ?? [] }));
      setAccounts(normalized.sort((a, b) => a.createdAt - b.createdAt));
    });
    subscribe<StoredSettings>(PERSONAL_COLLECTIONS.expenseSettings, '記帳設定', (data) => {
      const stored = data.find((item) => item.id === EXPENSE_SETTINGS_DOC_ID);
      setSettings({
        customCategories: stored?.customCategories ?? [],
        hiddenCategoryIds: stored?.hiddenCategoryIds ?? [],
        monthlyBudget: stored?.monthlyBudget ?? 0,
        // 舊的設定文件沒有這個欄位，補空物件，畫面就不用處理 undefined
        defaultAmounts: stored?.defaultAmounts ?? {},
      });
    });

    return () => subscriptions.forEach((unsubscribe) => unsubscribe());
  }, [user]);

  // ========== 權限檢查 ==========
  // 沒權限時直接丟錯，讓呼叫端的 toast 顯示原因，不要默默什麼都沒發生
  const requireUid = useCallback((): string => {
    if (!user || !canEdit) throw new Error('沒有編輯權限');
    return user.uid;
  }, [user, canEdit]);

  // ========== 收支紀錄 ==========
  const addRecord = useCallback(async (input: ExpenseRecordInput): Promise<string> => {
    const uid = requireUid();
    const id = crypto.randomUUID();
    await setDocument(uid, PERSONAL_COLLECTIONS.expenseRecords, id, { ...input, id, timestamp: Date.now() });
    return id;
  }, [requireUid]);

  const updateRecord = useCallback(async (id: string, input: ExpenseRecordInput): Promise<void> => {
    await updateDocument(requireUid(), PERSONAL_COLLECTIONS.expenseRecords, id, { ...input });
  }, [requireUid]);

  const deleteRecord = useCallback(async (id: string): Promise<void> => {
    await deleteDocument(requireUid(), PERSONAL_COLLECTIONS.expenseRecords, id);
  }, [requireUid]);

  // ========== 帳戶 ==========
  const saveAccount = useCallback(async (input: ExpenseAccountInput, existing?: ExpenseAccount): Promise<void> => {
    const uid = requireUid();
    // 非信用卡不需要日期，存成 null，切換類型後不會殘留舊的結帳日
    const cleaned: ExpenseAccountInput = {
      ...input,
      name: input.name.trim(),
      note: input.note.trim(),
      statementDay: input.type === 'credit' ? input.statementDay : null,
      dueDay: input.type === 'credit' ? input.dueDay : null,
    };

    if (existing) {
      await updateDocument(uid, PERSONAL_COLLECTIONS.expenseAccounts, existing.id, { ...cleaned });
      return;
    }
    const id = crypto.randomUUID();
    await setDocument(uid, PERSONAL_COLLECTIONS.expenseAccounts, id, {
      ...cleaned,
      id,
      paidStatements: [],
      createdAt: Date.now(),
    });
  }, [requireUid]);

  const deleteAccount = useCallback(async (id: string): Promise<void> => {
    await deleteDocument(requireUid(), PERSONAL_COLLECTIONS.expenseAccounts, id);
  }, [requireUid]);

  const togglePaidStatement = useCallback(async (account: ExpenseAccount, statementDate: string): Promise<void> => {
    const paid = account.paidStatements.includes(statementDate);
    // 只保留最近 12 期，文件不會隨時間無限變大
    const next = paid
      ? account.paidStatements.filter((date) => date !== statementDate)
      : [...account.paidStatements, statementDate].sort().slice(-12);
    await updateDocument(requireUid(), PERSONAL_COLLECTIONS.expenseAccounts, account.id, { paidStatements: next });
  }, [requireUid]);

  // ========== 記帳設定 ==========
  // 整份覆寫而不是 updateDocument：第一次存的時候文件還不存在，update 會失敗
  const saveSettings = useCallback(async (patch: Partial<ExpenseSettings>): Promise<void> => {
    const next: ExpenseSettings = { ...settings, ...patch };
    await setDocument(requireUid(), PERSONAL_COLLECTIONS.expenseSettings, EXPENSE_SETTINGS_DOC_ID, {
      id: EXPENSE_SETTINGS_DOC_ID,
      ...next,
    });
  }, [requireUid, settings]);

  return {
    records,
    accounts,
    settings,
    loading,
    loadError: Object.values(loadErrors).join('、') || null,
    canEdit,
    addRecord,
    updateRecord,
    deleteRecord,
    saveAccount,
    deleteAccount,
    togglePaidStatement,
    saveSettings,
  };
}
