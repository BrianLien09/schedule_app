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
  hasBalance,
  type AccountTransfer,
  type AccountTransferInput,
  type ExpenseAccount,
  type ExpenseAccountInput,
  type ExpenseRecord,
  type ExpenseRecordInput,
  type ExpenseSettings,
} from '@/data/expenses';
import { localDateKey } from '@/utils/agenda';
import { cashOpeningFor, openingBalanceFor } from '@/utils/expenses';

/** 設定文件存的欄位都可能缺（舊版本或手動刪過），讀進來時逐一補預設值 */
type StoredSettings = Partial<ExpenseSettings> & { id: string };

interface UseExpenseDataResult {
  records: ExpenseRecord[];
  accounts: ExpenseAccount[];
  transfers: AccountTransfer[];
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
  /** 回傳新轉帳的 id，畫面用來高亮剛轉的那一筆 */
  saveTransfer: (input: AccountTransferInput, existing?: AccountTransfer) => Promise<string>;
  deleteTransfer: (id: string) => Promise<void>;
  /** 使用者輸入目前手上有多少現金，反推成現金基準存起來 */
  setCashBalance: (target: number) => Promise<void>;
}

/**
 * 記帳資料 Hook
 *
 * 收支、帳戶、轉帳、設定都放在 /users/{uid}/ 個人路徑，即時訂閱四個 collection。
 * 全部都回來（成功或失敗）才結束 loading，避免先畫出空帳戶又跳出來。
 */
export function useExpenseData(): UseExpenseDataResult {
  const { user } = useAuth();
  const [records, setRecords] = useState<ExpenseRecord[]>([]);
  const [accounts, setAccounts] = useState<ExpenseAccount[]>([]);
  const [transfers, setTransfers] = useState<AccountTransfer[]>([]);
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
        setTransfers([]);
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
        if (settled.size === 4) setLoading(false);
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
      // 舊文件可能缺這幾個後來才加的欄位，補預設值，畫面就不用到處判斷 undefined
      const normalized = data.map((account) => ({
        ...account,
        paidStatements: account.paidStatements ?? [],
        openingBalance: account.openingBalance ?? 0,
        autopayAccountId: account.autopayAccountId ?? null,
        autopaySince: account.autopaySince ?? null,
      }));
      setAccounts(normalized.sort((a, b) => a.createdAt - b.createdAt));
    });
    subscribe<AccountTransfer>(PERSONAL_COLLECTIONS.accountTransfers, '轉帳紀錄', setTransfers);
    subscribe<StoredSettings>(PERSONAL_COLLECTIONS.expenseSettings, '記帳設定', (data) => {
      const stored = data.find((item) => item.id === EXPENSE_SETTINGS_DOC_ID);
      setSettings({
        customCategories: stored?.customCategories ?? [],
        hiddenCategoryIds: stored?.hiddenCategoryIds ?? [],
        monthlyBudget: stored?.monthlyBudget ?? 0,
        // 舊的設定文件沒有這個欄位，補空物件，畫面就不用處理 undefined
        defaultAmounts: stored?.defaultAmounts ?? {},
        cashOpeningBalance: stored?.cashOpeningBalance ?? 0,
        stockPayAccountId: stored?.stockPayAccountId ?? DEFAULT_EXPENSE_SETTINGS.stockPayAccountId,
        stockWatchGroups: stored?.stockWatchGroups ?? [],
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
    const now = new Date();
    const isCredit = input.type === 'credit';
    const autopayAccountId = isCredit ? input.autopayAccountId : null;

    // 自動扣繳帳戶沒變就沿用原本的起始日；新設定或換帳戶從今天開始算，過去的帳單不回頭扣
    const autopaySince = !autopayAccountId
      ? null
      : existing?.autopayAccountId === autopayAccountId
        ? existing.autopaySince ?? localDateKey(now)
        : localDateKey(now);

    // 使用者輸入的是「目前餘額」，反推成基準值存起來；沒輸入就保留原本的基準
    const draft: ExpenseAccount = {
      id: existing?.id ?? crypto.randomUUID(),
      createdAt: existing?.createdAt ?? Date.now(),
      paidStatements: existing?.paidStatements ?? [],
      openingBalance: existing?.openingBalance ?? 0,
      name: input.name.trim(),
      type: input.type,
      note: input.note.trim(),
      // 非信用卡不需要日期，存成 null，切換類型後不會殘留舊的結帳日
      statementDay: isCredit ? input.statementDay : null,
      dueDay: isCredit ? input.dueDay : null,
      autopayAccountId,
      autopaySince,
    };
    if (!hasBalance(input.type)) draft.openingBalance = 0;
    else if (input.currentBalance !== null) {
      draft.openingBalance = openingBalanceFor(input.currentBalance, draft, accounts, records, transfers, now);
    }

    if (existing) {
      await updateDocument(uid, PERSONAL_COLLECTIONS.expenseAccounts, existing.id, { ...draft });
      return;
    }
    await setDocument(uid, PERSONAL_COLLECTIONS.expenseAccounts, draft.id, { ...draft });
  }, [requireUid, accounts, records, transfers]);

  const deleteAccount = useCallback(async (id: string): Promise<void> => {
    const uid = requireUid();
    // 被刪掉的帳戶如果是某張卡的扣款帳戶，順便把那張卡改回手動繳，不留指向不存在帳戶的設定
    const linkedCards = accounts.filter((account) => account.autopayAccountId === id);
    await Promise.all(linkedCards.map((card) => updateDocument(uid, PERSONAL_COLLECTIONS.expenseAccounts, card.id, {
      autopayAccountId: null,
      autopaySince: null,
    })));
    await deleteDocument(uid, PERSONAL_COLLECTIONS.expenseAccounts, id);
  }, [requireUid, accounts]);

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

  // ========== 轉帳 ==========
  const saveTransfer = useCallback(async (input: AccountTransferInput, existing?: AccountTransfer): Promise<string> => {
    const uid = requireUid();
    const cleaned: AccountTransferInput = { ...input, note: input.note.trim() };
    if (existing) {
      await updateDocument(uid, PERSONAL_COLLECTIONS.accountTransfers, existing.id, { ...cleaned });
      return existing.id;
    }
    const id = crypto.randomUUID();
    await setDocument(uid, PERSONAL_COLLECTIONS.accountTransfers, id, { ...cleaned, id, timestamp: Date.now() });
    return id;
  }, [requireUid]);

  const deleteTransfer = useCallback(async (id: string): Promise<void> => {
    await deleteDocument(requireUid(), PERSONAL_COLLECTIONS.accountTransfers, id);
  }, [requireUid]);

  const setCashBalance = useCallback(async (target: number): Promise<void> => {
    await saveSettings({ cashOpeningBalance: cashOpeningFor(target, records, transfers) });
  }, [saveSettings, records, transfers]);

  return {
    records,
    accounts,
    transfers,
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
    saveTransfer,
    deleteTransfer,
    setCashBalance,
  };
}
