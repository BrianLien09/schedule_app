'use client';

import { useMemo, useState } from 'react';
import type { ExpenseKind, ExpenseRecord, ExpenseSettings } from '@/data/expenses';
import { EditorSegmented } from '@/components/shared/EditorForm';
import { formatMoney, lastAmountForCategory, validateDefaultAmount, visibleCategories } from '@/utils/expenses';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import type { CategoryStyle } from './ExpenseRecordForm';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './Expense.module.css';

const KIND_OPTIONS: { value: ExpenseKind; label: string }[] = [
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
];

interface ExpenseDefaultAmountPanelProps {
  settings: ExpenseSettings;
  records: ExpenseRecord[];
  canEdit: boolean;
  onSave: (defaultAmounts: Record<string, number>) => Promise<void>;
}

/** 把存檔的數字轉成輸入框用的字串，沒設定就是空白 */
function toDraft(amounts: Record<string, number>): Record<string, string> {
  const draft: Record<string, string> = {};
  for (const [id, amount] of Object.entries(amounts)) {
    if (amount > 0) draft[id] = String(amount);
  }
  return draft;
}

/**
 * 分類預設金額的管理頁
 *
 * 早餐固定 65、通勤固定 1200 這種，設好之後點分類就直接帶入，不會被某次多買的一杯飲料影響。
 * 留空的分類照舊帶入上一筆，所以輸入框的提示文字直接寫出「上次 $65」，看得出不設定會帶什麼。
 * 整頁改完按一次儲存：一格一格自動存會在打字途中寫進半個數字。
 */
export default function ExpenseDefaultAmountPanel({ settings, records, canEdit, onSave }: ExpenseDefaultAmountPanelProps) {
  // ========== 狀態 ==========
  const [kind, setKind] = useState<ExpenseKind>('expense');
  const [draft, setDraft] = useState<Record<string, string>>(() => toDraft(settings.defaultAmounts));
  const [busy, setBusy] = useState(false);

  const categories = visibleCategories(settings, kind);
  const saved = useMemo(() => toDraft(settings.defaultAmounts), [settings.defaultAmounts]);

  // ========== 檢查與比對 ==========
  const errors = Object.fromEntries(
    Object.entries(draft).map(([id, text]) => [id, validateDefaultAmount(text)]),
  );
  const hasError = Object.values(errors).some(Boolean);
  // 空字串和沒有這個 key 視為相同，才不會清空再打回去就被當成有改
  const changedIds = new Set([...Object.keys(draft), ...Object.keys(saved)].filter(
    (id) => (draft[id] ?? '') !== (saved[id] ?? ''),
  ));
  const setCount = Object.values(draft).filter((text) => text.trim() !== '').length;

  // ========== 事件處理 ==========
  const change = (id: string, text: string): void => {
    setDraft((current) => ({ ...current, [id]: text.replace(/[^0-9]/g, '').slice(0, 8) }));
  };

  const save = async (): Promise<void> => {
    if (busy || hasError || changedIds.size === 0) return;
    const next: Record<string, number> = {};
    for (const [id, text] of Object.entries(draft)) {
      if (text.trim() !== '') next[id] = Number(text);
    }
    setBusy(true);
    try {
      await onSave(next);
    } finally {
      setBusy(false);
    }
  };

  // ========== 畫面 ==========
  return (
    <section className={`${styles.panel} page-section-enter`} aria-labelledby="default-amount-title">
      <div className={styles.panelHeader}>
        <h2 id="default-amount-title" className={styles.panelTitle}>預設金額</h2>
        <EditorSegmented value={kind} options={KIND_OPTIONS} ariaLabel="收支類型" size="compact" onChange={setKind} />
      </div>
      <p className={styles.panelHint}>
        記帳時點分類會先帶入這裡的金額；留空的分類會帶入上一筆記的金額。目前設定了 {setCount} 個分類。
      </p>

      {/* 切換收支時換 key，清單重新錯開進場 */}
      <ul key={kind} className={styles.defaultList}>
        {categories.map((category, index) => {
          const style: CategoryStyle = { '--cat-color': category.color, animationDelay: `${Math.min(index, 12) * 25}ms` };
          const last = lastAmountForCategory(records, category.id);
          const value = draft[category.id] ?? '';
          const error = errors[category.id];
          const inputId = `default-amount-${category.id}`;
          return (
            <li key={category.id} className={styles.defaultRow} style={style}>
              <label htmlFor={inputId} className={styles.defaultLabel}>
                <span className={styles.categoryIcon}>
                  <ExpenseCategoryIcon icon={category.icon} size={18} />
                </span>
                <span className={styles.defaultName}>
                  {category.name}
                  {changedIds.has(category.id) && <span className={styles.defaultChanged}>未儲存</span>}
                </span>
              </label>
              <div className={`${styles.defaultField} ${error ? styles.defaultFieldError : ''} ${value ? styles.defaultFieldSet : ''}`}>
                <span aria-hidden="true">$</span>
                <input
                  id={inputId}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  // 提示文字寫出不設定時會帶什麼，使用者才知道要不要特別設
                  placeholder={last !== null ? `上次 ${formatMoney(last)}` : '未設定'}
                  value={value}
                  disabled={!canEdit || busy}
                  aria-invalid={Boolean(error)}
                  onChange={(event) => change(category.id, event.target.value)}
                />
                {value && (
                  <button
                    type="button"
                    className={styles.defaultClear}
                    aria-label={`清除${category.name}的預設金額`}
                    disabled={!canEdit || busy}
                    onClick={() => change(category.id, '')}
                  >
                    清除
                  </button>
                )}
              </div>
              {error && <p className={`${formStyles.error} ${styles.defaultError}`} role="alert">{error}</p>}
            </li>
          );
        })}
      </ul>

      {/* 儲存列黏在底部：清單很長，改完不用捲回最上面找按鈕 */}
      <div className={styles.defaultActions}>
        <span className={styles.defaultStatus}>
          {changedIds.size > 0 ? `有 ${changedIds.size} 個分類尚未儲存` : '所有變更都已儲存'}
        </span>
        <button
          type="button"
          className={`${formStyles.btn} ${formStyles.btnSave}`}
          disabled={!canEdit || busy || hasError || changedIds.size === 0}
          onClick={() => { void save(); }}
        >
          {busy ? '儲存中…' : '儲存'}
        </button>
      </div>
    </section>
  );
}
