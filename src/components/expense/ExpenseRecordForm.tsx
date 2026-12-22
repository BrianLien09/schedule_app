'use client';

import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import type { ExpenseAccount, ExpenseKind, ExpenseRecord, ExpenseRecordInput, ExpenseSettings } from '@/data/expenses';
import { useExpenseDraft } from '@/hooks/useExpenseDraft';
import { EditorField, EditorSegmented } from '@/components/shared/EditorForm';
import DatePicker from '@/components/shared/pickers/DatePicker';
import { PillGroup } from '@/components/shared/pickers/OptionPicker';
import { ChevronLeftIcon, ChevronRightIcon, TagIcon, WalletIcon } from '@/components/shared/Icons';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './Expense.module.css';

/** CSS 自訂屬性不在 CSSProperties 內，交集型別讓每顆分類按鈕帶自己的顏色 */
export type CategoryStyle = CSSProperties & Record<'--cat-color', string>;

export const KIND_OPTIONS: { value: ExpenseKind; label: string }[] = [
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
];

interface ExpenseRecordFormProps {
  accounts: ExpenseAccount[];
  /** 自訂分類與隱藏設定 */
  settings: ExpenseSettings;
  initial?: ExpenseRecordInput;
  /** 月曆上選的那天，補記時直接帶入 */
  defaultDate?: string;
  /** 傳入既有紀錄時，點分類會自動帶入那個分類上次的金額（快速記帳用） */
  records?: ExpenseRecord[];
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
  /** 有傳才顯示「預設金額」連結，跳到預設金額管理頁 */
  onManageDefaults?: () => void;
}

export default function ExpenseRecordForm({
  accounts,
  settings,
  initial,
  defaultDate,
  records,
  submitLabel,
  keepAfterSubmit,
  compactDate,
  disabled,
  onSubmit,
  extraAction,
  onManageCategories,
  onManageDefaults,
}: ExpenseRecordFormProps) {
  // ========== 表單狀態 ==========
  const draft = useExpenseDraft({ accounts, settings, initial, defaultDate, records });
  const [dateOpen, setDateOpen] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const locked = draft.busy || disabled;

  // ========== 事件處理 ==========
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (disabled) return;
    const saved = await draft.submit(onSubmit);
    // 失敗把焦點拉回金額，成功且要連續記帳也回到金額，直接打下一筆
    if (!saved || keepAfterSubmit) amountRef.current?.focus();
    if (saved && keepAfterSubmit) draft.clearAmountAndNote();
  };

  // ========== 畫面 ==========
  return (
    <form className={formStyles.form} onSubmit={(event) => { void submit(event); }}>
      {/* 金額放最上面、字最大：記帳最常改的就是這格 */}
      <div className={styles.amountRow}>
        <EditorSegmented value={draft.kind} options={KIND_OPTIONS} ariaLabel="收支類型" onChange={draft.changeKind} />
        <label className={`${styles.amountField} ${draft.kind === 'income' ? styles.amountIncome : ''}`}>
          <span className={styles.amountPrefix} aria-hidden="true">$</span>
          <input
            ref={amountRef}
            className={styles.amountInput}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label="金額"
            placeholder="0"
            value={draft.amountText}
            // 送出中用唯讀而不是 disabled：disabled 的欄位無法 focus，記完一筆就不能直接接著輸入下一筆
            readOnly={draft.busy}
            disabled={disabled}
            onChange={(event) => {
              const next = event.target.value;
              // 金額是自動帶入的時候，接著打的數字代表新金額：65 後面打 80 要變 80，不是 6580。
              // 不用「聚焦時全選」：滑鼠放開會把選取取消，而且欄位本來就有焦點時根本不會觸發
              if (draft.amountAutoFilled && next.startsWith(draft.amountText) && next.length > draft.amountText.length) {
                draft.setAmountText(next.slice(draft.amountText.length));
                return;
              }
              draft.setAmountText(next);
            }}
          />
          {draft.amountAutoFilled && <span key={draft.categoryId} className={styles.autoFillBadge}>{draft.autoFillSource === 'default' ? '預設金額' : '上次金額'}</span>}
        </label>
      </div>

      <div className={styles.categorySection}>
        <div className={styles.categoryHeader}>
          <span className={formStyles.label}>分類</span>
          <span className={styles.categoryLinks}>
            {onManageDefaults && (
              <button type="button" className={styles.linkButton} onClick={onManageDefaults}>
                <WalletIcon size={14} />預設金額
              </button>
            )}
            {onManageCategories && (
              <button type="button" className={styles.linkButton} onClick={onManageCategories}>
                <TagIcon size={14} />管理分類
              </button>
            )}
          </span>
        </div>
        {/* 切換收支時換 key，整排按鈕重新錯開進場，看得出分類換了一組 */}
        <div key={draft.kind} className={styles.categoryGrid} role="group" aria-label="分類">
          {draft.categories.map((category, index) => {
            const selected = category.id === draft.categoryId;
            const style: CategoryStyle = { '--cat-color': category.color, animationDelay: `${Math.min(index, 12) * 18}ms` };
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={selected}
                disabled={locked}
                className={`${styles.categoryChip} ${selected ? styles.categoryChipActive : ''}`}
                style={style}
                onClick={() => draft.selectCategory(category.id)}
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
        <PillGroup ariaLabel="付款方式" options={draft.accountOptions} value={draft.accountId} onChange={draft.setAccountId} disabled={locked} />
      </EditorField>

      <div className={styles.dateRow}>
        {/* 日期左右各一顆箭頭：以目前選的日期為準往前後一天，補記一整週的帳不用每次開月曆 */}
        <div className={styles.dateStepper}>
          <button
            type="button"
            className={styles.dayStep}
            aria-label="前一天"
            disabled={locked}
            onClick={() => { draft.shiftDate(-1); setDateOpen(false); }}
          >
            <ChevronLeftIcon size={18} />
          </button>
          <DatePicker
            label="日期"
            value={draft.date}
            onChange={draft.setDate}
            isOpen={dateOpen}
            onOpenChange={setDateOpen}
            compact={compactDate}
            disabled={locked}
          />
          <button
            type="button"
            className={styles.dayStep}
            aria-label="後一天"
            disabled={locked}
            onClick={() => { draft.shiftDate(1); setDateOpen(false); }}
          >
            <ChevronRightIcon size={18} />
          </button>
        </div>
        <input
          className={formStyles.control}
          aria-label="備註"
          placeholder="備註（選填）"
          maxLength={100}
          value={draft.note}
          disabled={locked}
          onChange={(event) => draft.setNote(event.target.value)}
        />
      </div>

      {draft.error && <p className={formStyles.error} role="alert">{draft.error}</p>}

      <div className={formStyles.actions}>
        {extraAction}
        <button type="submit" className={`${formStyles.btn} ${formStyles.btnSave}`} disabled={locked}>
          {draft.busy ? '儲存中…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
