import { useState } from 'react';
import {
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  allCategories,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseCategory,
  type ExpenseKind,
  type ExpenseRecord,
  type ExpenseRecordInput,
  type ExpenseSettings,
} from '@/data/expenses';
import { addCalendarDays, localDateKey } from '@/utils/agenda';
import { parseDateKey } from '@/utils/pickerDateTime';
import { suggestedAmount, validateExpenseRecord, visibleCategories, type AmountSuggestion } from '@/utils/expenses';

/** 金額最多 8 位數，一億以下夠用，也避免手滑按太多 0 */
const MAX_AMOUNT_DIGITS = 8;

interface AccountOption {
  value: string;
  label: string;
}

interface UseExpenseDraftOptions {
  accounts: ExpenseAccount[];
  settings: ExpenseSettings;
  initial?: ExpenseRecordInput;
  /** 月曆上選的那天；選了別天日期就跟著換，沒選時用今天 */
  defaultDate?: string;
  /** 有傳才會在點分類時自動帶入金額（預設金額或上一筆）；編輯舊紀錄不傳，避免改分類時把原本的金額換掉 */
  records?: ExpenseRecord[];
}

export interface ExpenseDraft {
  kind: ExpenseKind;
  amountText: string;
  categoryId: string;
  accountId: string;
  date: string;
  note: string;
  error: string;
  busy: boolean;
  /** 目前的金額是自動帶入的上次金額：再點別的分類會換掉，按數字鍵會直接覆蓋 */
  amountAutoFilled: boolean;
  /** 自動帶入的來源：分類的預設金額或上一筆；不是自動帶入時為 null */
  autoFillSource: AmountSuggestion['source'] | null;
  /** 目前收支類型下看得到的分類 */
  categories: ExpenseCategory[];
  accountOptions: AccountOption[];
  changeKind: (next: ExpenseKind) => void;
  /** 可傳新字串，或傳函式從目前的值算出新值（數字鍵盤連點時不會讀到舊值） */
  setAmountText: (next: string | ((current: string) => string)) => void;
  selectCategory: (id: string) => void;
  setAccountId: (id: string) => void;
  setDate: (date: string) => void;
  /** 以目前選的日期為準往前／往後移幾天，連續補記好幾天的帳時一直按「後一天」就好 */
  shiftDate: (days: number) => void;
  setNote: (note: string) => void;
  /** 驗證通過才呼叫 onSubmit；回傳 true 代表成功存下 */
  submit: (onSubmit: (input: ExpenseRecordInput) => Promise<void>) => Promise<boolean>;
  /** 連續記帳用：清掉金額與備註，分類、帳戶、日期保留 */
  clearAmountAndNote: () => void;
}

/**
 * 一筆記帳紀錄的草稿狀態
 *
 * 桌面的行內表單和手機的底部抽屜長得完全不同，但「切收支要換分類、金額只收數字、送出前驗證」
 * 這些規則必須一致，所以把狀態與規則抽出來，兩邊只負責畫面。
 */
export function useExpenseDraft({ accounts, settings, initial, defaultDate, records }: UseExpenseDraftOptions): ExpenseDraft {
  // ========== 草稿欄位 ==========
  const [kind, setKind] = useState<ExpenseKind>(initial?.kind ?? 'expense');
  // 金額用字串存，輸入到一半（空白）時不會被轉成 0
  const [amountText, setAmountTextRaw] = useState(initial ? String(initial.amount) : '');
  // 預設選第一個沒被隱藏的分類，使用者把「午餐」藏起來後就不會一進來就選到它
  const [categoryId, setCategoryId] = useState(
    () => initial?.categoryId ?? visibleCategories(settings, 'expense')[0]?.id ?? 'other',
  );
  const [accountId, setAccountId] = useState(initial?.accountId ?? CASH_ACCOUNT_ID);
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? localDateKey(new Date()));
  // 只在外面選的日期真的變了才覆蓋，使用者自己在表單改的日期不會被蓋掉
  const [lastDefaultDate, setLastDefaultDate] = useState(defaultDate);
  if (defaultDate !== lastDefaultDate) {
    setLastDefaultDate(defaultDate);
    setDate(defaultDate ?? localDateKey(new Date()));
  }
  const [note, setNote] = useState(initial?.note ?? '');
  const [autoFillSource, setAutoFillSource] = useState<AmountSuggestion['source'] | null>(null);
  const amountAutoFilled = autoFillSource !== null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // ========== 衍生資料 ==========
  const categoryList = allCategories(settings);
  const categories = visibleCategories(settings, kind, initial?.categoryId);
  // 帳戶被刪掉的舊紀錄仍保留原本的選項，編輯時才不會被默默改成現金
  const accountOptions: AccountOption[] = [
    { value: CASH_ACCOUNT_ID, label: CASH_ACCOUNT_LABEL },
    ...accounts.map((account) => ({ value: account.id, label: account.name })),
    ...(accountId && !accounts.some((account) => account.id === accountId)
      ? [{ value: accountId, label: '已刪除的帳戶' }]
      : []),
  ];

  // ========== 欄位操作 ==========
  /**
   * 換分類時帶入這個分類的預設金額（沒設定就用上一筆），早餐、通勤這種固定花費點一下就好。
   * 只在金額是空的、或目前的金額本來就是自動帶入的時候才換，使用者自己打的數字絕對不動。
   */
  const applyCategory = (id: string): void => {
    setCategoryId(id);
    setError('');
    if (!records || (amountText !== '' && !amountAutoFilled)) return;

    // 預設金額優先，沒設定才看上一筆
    const suggestion = suggestedAmount(id, settings.defaultAmounts, records);
    if (suggestion) {
      setAmountTextRaw(String(suggestion.amount));
      setAutoFillSource(suggestion.source);
    } else if (amountAutoFilled) {
      // 新分類沒預設也沒記過，前一個分類帶進來的金額不屬於它，清掉比較不會記錯
      setAmountTextRaw('');
      setAutoFillSource(null);
    }
  };

  // 切換收支時分類一定要跟著換，不然會出現「收入／午餐」這種組合
  const changeKind = (next: ExpenseKind): void => {
    setKind(next);
    setError('');
    if (findExpenseCategory(categoryId, categoryList).kind !== next) {
      applyCategory(visibleCategories(settings, next)[0]?.id ?? (next === 'expense' ? 'other' : 'income-other'));
    }
  };

  // 只留數字，手機貼上「1,200」也能正確變成 1200；開頭的 0 拿掉，數字鍵盤連按 0 才不會變成 000
  const setAmountText = (next: string | ((current: string) => string)): void => {
    setAmountTextRaw((current) => {
      const text = typeof next === 'function' ? next(current) : next;
      const digits = text.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, MAX_AMOUNT_DIGITS);
      return digits === '0' ? '' : digits;
    });
    // 使用者動過金額就不再是自動帶入的，之後換分類不會被蓋掉
    setAutoFillSource(null);
    setError('');
  };

  // ========== 送出 ==========
  const submit = async (onSubmit: (input: ExpenseRecordInput) => Promise<void>): Promise<boolean> => {
    if (busy) return false;

    const input: ExpenseRecordInput = {
      kind,
      amount: Number(amountText),
      categoryId,
      accountId,
      date,
      note: note.trim(),
    };
    const failure = validateExpenseRecord(input, categoryList);
    if (failure) {
      setError(failure);
      return false;
    }

    setBusy(true);
    setError('');
    try {
      await onSubmit(input);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const shiftDate = (days: number): void => {
    setDate((current) => {
      const base = parseDateKey(current) ?? new Date();
      return localDateKey(addCalendarDays(base, days));
    });
  };

  const clearAmountAndNote = (): void => {
    setAmountTextRaw('');
    setAutoFillSource(null);
    setNote('');
  };

  return {
    kind,
    amountText,
    categoryId,
    accountId,
    date,
    note,
    error,
    busy,
    amountAutoFilled,
    autoFillSource,
    categories,
    accountOptions,
    changeKind,
    setAmountText,
    selectCategory: applyCategory,
    setAccountId,
    setDate,
    shiftDate,
    setNote,
    submit,
    clearAmountAndNote,
  };
}
