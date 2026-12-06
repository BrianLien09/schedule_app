'use client';

import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import {
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  allCategories,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseKind,
  type ExpenseRecordInput,
  type ExpenseSettings,
} from '@/data/expenses';
import { EditorField, EditorSegmented } from '@/components/shared/EditorForm';
import DatePicker from '@/components/shared/pickers/DatePicker';
import { PillGroup } from '@/components/shared/pickers/OptionPicker';
import { localDateKey } from '@/utils/agenda';
import { validateExpenseRecord, visibleCategories } from '@/utils/expenses';
import { TagIcon } from '@/components/shared/Icons';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './Expense.module.css';

/** CSS 自訂屬性不在 CSSProperties 內，交集型別讓每顆分類按鈕帶自己的顏色 */
type CategoryStyle = CSSProperties & Record<'--cat-color', string>;

const KIND_OPTIONS: { value: ExpenseKind; label: string }[] = [
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
];

interface ExpenseRecordFormProps {
  accounts: ExpenseAccount[];
  /** 自訂分類與隱藏設定 */
  settings: ExpenseSettings;
  initial?: ExpenseRecordInput;
  submitLabel: string;
  /** 快速記帳：送出後清空金額與備註，但保留分類、帳戶、日期，方便連續記好幾筆 */
  keepAfterSubmit?: boolean;
  /** 頁面上的表單用精簡日期按鈕；彈窗內用行內月曆，避免浮層被裁切 */
  compactDate?: boolean;
  disabled?: boolean;
  onSubmit: (input: ExpenseRecordInput) => Promise<void>;
  /** 送出按鈕左邊的額外按鈕，例如編輯彈窗的刪除 */
  extraAction?: ReactNode;
  /** 有傳才顯示「管理分類」按鈕，編輯彈窗裡不需要 */
  onManageCategories?: () => void;
}

export default function ExpenseRecordForm({
  accounts,
  settings,
  initial,
  submitLabel,
  keepAfterSubmit,
  compactDate,
  disabled,
  onSubmit,
  extraAction,
  onManageCategories,
}: ExpenseRecordFormProps) {
  // ========== 表單狀態 ==========
  const [kind, setKind] = useState<ExpenseKind>(initial?.kind ?? 'expense');
  // 金額用字串存，輸入到一半（空白）時不會被轉成 0
  const [amountText, setAmountText] = useState(initial ? String(initial.amount) : '');
  // 預設選第一個沒被隱藏的分類，使用者把「午餐」藏起來後就不會一進來就選到它
  const [categoryId, setCategoryId] = useState(
    () => initial?.categoryId ?? visibleCategories(settings, 'expense')[0]?.id ?? 'other',
  );
  const [accountId, setAccountId] = useState(initial?.accountId ?? CASH_ACCOUNT_ID);
  const [date, setDate] = useState(initial?.date ?? localDateKey(new Date()));
  const [note, setNote] = useState(initial?.note ?? '');
  const [dateOpen, setDateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const amountRef = useRef<HTMLInputElement>(null);

  const categoryList = allCategories(settings);
  const categories = visibleCategories(settings, kind, initial?.categoryId);
  // 帳戶被刪掉的舊紀錄仍保留原本的選項，編輯時才不會被默默改成現金
  const accountOptions = [
    { value: CASH_ACCOUNT_ID, label: CASH_ACCOUNT_LABEL },
    ...accounts.map((account) => ({ value: account.id, label: account.name })),
    ...(accountId && !accounts.some((account) => account.id === accountId)
      ? [{ value: accountId, label: '已刪除的帳戶' }]
      : []),
  ];

  // ========== 事件處理 ==========
  // 切換收支時分類一定要跟著換，不然會出現「收入／午餐」這種組合
  const changeKind = (next: ExpenseKind): void => {
    setKind(next);
    setError('');
    if (findExpenseCategory(categoryId, categoryList).kind !== next) {
      setCategoryId(visibleCategories(settings, next)[0]?.id ?? (next === 'expense' ? 'other' : 'income-other'));
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (busy || disabled) return;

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
      amountRef.current?.focus();
      return;
    }

    setBusy(true);
    setError('');
    try {
      await onSubmit(input);
      if (keepAfterSubmit) {
        setAmountText('');
        setNote('');
        amountRef.current?.focus();
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  // ========== 畫面 ==========
  return (
    <form className={formStyles.form} onSubmit={(event) => { void submit(event); }}>
      {/* 金額放最上面、字最大：記帳最常改的就是這格 */}
      <div className={styles.amountRow}>
        <EditorSegmented value={kind} options={KIND_OPTIONS} ariaLabel="收支類型" onChange={changeKind} />
        <label className={`${styles.amountField} ${kind === 'income' ? styles.amountIncome : ''}`}>
          <span className={styles.amountPrefix} aria-hidden="true">$</span>
          <input
            ref={amountRef}
            className={styles.amountInput}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label="金額"
            placeholder="0"
            value={amountText}
            // 送出中用唯讀而不是 disabled：disabled 的欄位無法 focus，記完一筆就不能直接接著輸入下一筆
            readOnly={busy}
            disabled={disabled}
            onChange={(event) => {
              // 只留數字，手機貼上「1,200」也能正確變成 1200
              setAmountText(event.target.value.replace(/[^0-9]/g, '').slice(0, 8));
              setError('');
            }}
          />
        </label>
      </div>

      <div className={styles.categorySection}>
        <div className={styles.categoryHeader}>
          <span className={formStyles.label}>分類</span>
          {onManageCategories && (
            <button type="button" className={styles.linkButton} onClick={onManageCategories}>
              <TagIcon size={14} />管理分類
            </button>
          )}
        </div>
        {/* 切換收支時換 key，整排按鈕重新錯開進場，看得出分類換了一組 */}
        <div key={kind} className={styles.categoryGrid} role="group" aria-label="分類">
          {categories.map((category, index) => {
            const selected = category.id === categoryId;
            const style: CategoryStyle = { '--cat-color': category.color, animationDelay: `${Math.min(index, 12) * 18}ms` };
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={selected}
                disabled={busy || disabled}
                className={`${styles.categoryChip} ${selected ? styles.categoryChipActive : ''}`}
                style={style}
                onClick={() => { setCategoryId(category.id); setError(''); }}
              >
                <span className={styles.categoryIcon}>
                  <ExpenseCategoryIcon icon={category.icon} size={18} />
                </span>
                <span className={styles.categoryName}>{category.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <EditorField label="付款方式" hint={accounts.length === 0 ? '到「帳戶與卡片」新增銀行帳戶或信用卡後，就能選擇用哪張卡付款' : undefined}>
        <PillGroup ariaLabel="付款方式" options={accountOptions} value={accountId} onChange={setAccountId} disabled={busy || disabled} />
      </EditorField>

      <div className={formStyles.row}>
        <DatePicker
          label="日期"
          value={date}
          onChange={setDate}
          isOpen={dateOpen}
          onOpenChange={setDateOpen}
          compact={compactDate}
          disabled={busy || disabled}
        />
        <input
          className={formStyles.control}
          aria-label="備註"
          placeholder="備註（選填）"
          maxLength={100}
          value={note}
          disabled={busy || disabled}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>

      {error && <p className={formStyles.error} role="alert">{error}</p>}

      <div className={formStyles.actions}>
        {extraAction}
        <button type="submit" className={`${formStyles.btn} ${formStyles.btnSave}`} disabled={busy || disabled}>
          {busy ? '儲存中…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
