'use client';

import { useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import type { ExpenseCategory, ExpenseRecord } from '@/data/expenses';
import { useCountUp } from '@/hooks/useCountUp';
import MonthStepper from '@/components/shared/pickers/MonthStepper';
import { PencilIcon } from '@/components/shared/Icons';
import { budgetStatus, categoryBreakdown, formatMoney, summarizeRecords } from '@/utils/expenses';
import { monthKeyOf } from '@/utils/pickerDateTime';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import styles from './ExpenseReceipt.module.css';

/** CSS 自訂屬性：--cat-color 給分類顏色、--line 控制每一行的列印延遲 */
type LineStyle = CSSProperties & Record<'--cat-color' | '--line', string | number>;

/** 收據最多列幾行分類，再多手機上要捲很久；剩下的合併成「其餘分類」 */
const MAX_LINES = 8;

interface ExpenseReceiptProps {
  /** 已篩選好的當月紀錄 */
  records: ExpenseRecord[];
  categories: ExpenseCategory[];
  monthKey: string;
  onMonthChange: (monthKey: string) => void;
  /** 每記一筆就 +1，收據會重新「印」一次 */
  printCount: number;
  budget: number;
  canEdit: boolean;
  onSaveBudget: (amount: number) => Promise<void>;
  onExport: () => void;
  exporting: boolean;
}

type StampTone = 'done' | 'live' | 'future' | 'over';

/** 印章：超支優先，其次依月份是過去、本月或未來 */
function stampOf(monthKey: string, isOver: boolean): { label: string; tone: StampTone } {
  if (isOver) return { label: '超支', tone: 'over' };
  const current = monthKeyOf(new Date());
  if (monthKey < current) return { label: '已結算', tone: 'done' };
  if (monthKey === current) return { label: '記帳中', tone: 'live' };
  return { label: '未開始', tone: 'future' };
}

/**
 * 月結收據
 *
 * 沿用薪資單的「出紙機」造型，讓兩個財務頁面看起來是同一套：
 * 紙張從出紙口吐出來，分類明細一行一行印出，最後蓋章。
 * 換月份或新記一筆時以 key 重新掛載紙張，重播列印動畫，使用者一眼就知道收據更新了。
 */
export default function ExpenseReceipt({
  records,
  categories,
  monthKey,
  onMonthChange,
  printCount,
  budget,
  canEdit,
  onSaveBudget,
  onExport,
  exporting,
}: ExpenseReceiptProps) {
  // ========== 金額整理 ==========
  const summary = useMemo(() => summarizeRecords(records), [records]);
  const breakdown = useMemo(() => categoryBreakdown(records, categories), [records, categories]);
  const lines = breakdown.slice(0, MAX_LINES);
  const restAmount = breakdown.slice(MAX_LINES).reduce((sum, item) => sum + item.amount, 0);
  const status = budgetStatus(budget, summary.expense, monthKey, new Date());
  const stamp = stampOf(monthKey, status?.level === 'over');
  const animatedExpense = useCountUp(summary.expense);
  const balance = summary.income - summary.expense;
  const [year, month] = monthKey.split('-').map(Number);

  // 收據最後幾行（合計、預算）的列印順序接在分類明細後面
  const lineCount = lines.length + (restAmount > 0 ? 1 : 0) + (summary.income > 0 ? 1 : 0);

  // ========== 預算編輯 ==========
  const [editingBudget, setEditingBudget] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [budgetError, setBudgetError] = useState('');

  const startEditing = (): void => {
    setDraft(budget ? String(budget) : '');
    setBudgetError('');
    setEditingBudget(true);
  };

  const submitBudget = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const amount = draft.trim() === '' ? 0 : Number(draft);
    if (!Number.isInteger(amount) || amount < 0) {
      setBudgetError('請輸入 0 以上的整數');
      return;
    }
    setSaving(true);
    try {
      await onSaveBudget(amount);
      setEditingBudget(false);
    } catch (failure) {
      setBudgetError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setSaving(false);
    }
  };

  const lineStyle = (index: number, color = 'var(--color-primary)'): LineStyle => ({ '--cat-color': color, '--line': index });

  // ========== 畫面 ==========
  return (
    <section className={styles.receipt} aria-label={`${month} 月記帳收據`}>
      {/* 出紙機台：跟薪資單同一款深石板藍 */}
      <header className={styles.printer}>
        <div className={styles.printerText}>
          <p className={styles.eyebrow}>
            {/* 換 key 重播閃爍：每次重新列印時指示燈閃幾下 */}
            <span key={`${monthKey}-${printCount}`} className={styles.led} aria-hidden="true" />
            RECEIPT
          </p>
          <h2 className={styles.title}>月結收據</h2>
        </div>
        <div className={styles.printerActions}>
          <MonthStepper value={monthKey} onChange={onMonthChange} ariaLabel="切換月份" />
          <button
            type="button"
            className={styles.exportButton}
            disabled={exporting || records.length === 0}
            title={records.length === 0 ? '這個月沒有紀錄可以匯出' : undefined}
            onClick={onExport}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="m7 10 5 5 5-5" />
              <path d="M12 15V3" />
            </svg>
            {exporting ? '匯出中…' : '匯出 Excel'}
          </button>
        </div>
        <span className={styles.slot} aria-hidden="true" />
      </header>

      <div className={styles.feed}>
        <article
          key={`${monthKey}-${printCount}`}
          className={styles.paper}
          style={{ '--total-lines': lineCount + 4 } as CSSProperties}
        >
          <div className={styles.paperHead}>
            <div>
              <span className={styles.serial}>No. {year}-{String(month).padStart(2, '0')}・共 {summary.count} 筆</span>
              <h3 className={styles.paperTitle}>{year} 年 {month} 月</h3>
            </div>
            <span className={`${styles.stamp} ${styles[`stamp_${stamp.tone}`]}`}>{stamp.label}</span>
          </div>

          {/* 分類明細：點點引線連到金額，像超商收據的品項 */}
          {lines.length === 0 && summary.income === 0 ? (
            <p className={styles.emptyLine} style={lineStyle(0)}>這個月還沒有任何紀錄</p>
          ) : (
            <ul className={styles.lines}>
              {lines.map(({ category, amount, ratio }, index) => (
                <li key={category.id} className={styles.line} style={lineStyle(index, category.color)}>
                  <span className={styles.lineName}>
                    <span className={styles.lineIcon}><ExpenseCategoryIcon icon={category.icon} size={14} /></span>
                    {category.name}
                    <small>{Math.round(ratio * 100)}%</small>
                  </span>
                  <span className={styles.leader} aria-hidden="true" />
                  <span className={styles.lineAmount}>{formatMoney(amount)}</span>
                </li>
              ))}
              {restAmount > 0 && (
                <li className={styles.line} style={lineStyle(lines.length, '#78716c')}>
                  <span className={styles.lineName}>其餘分類</span>
                  <span className={styles.leader} aria-hidden="true" />
                  <span className={styles.lineAmount}>{formatMoney(restAmount)}</span>
                </li>
              )}
              {summary.income > 0 && (
                <li className={`${styles.line} ${styles.lineIncome}`} style={lineStyle(lineCount - 1, '#4f7a4e')}>
                  <span className={styles.lineName}>收入合計</span>
                  <span className={styles.leader} aria-hidden="true" />
                  <span className={styles.lineAmount}>+{formatMoney(summary.income)}</span>
                </li>
              )}
            </ul>
          )}

          <div className={styles.tear} aria-hidden="true" />

          <div className={styles.total} style={lineStyle(lineCount)}>
            <span className={styles.totalLabel}>本月支出</span>
            <span className={styles.totalValue}>
              <span className={styles.totalCurrency}>NT$</span>
              {animatedExpense.toLocaleString('zh-TW')}
            </span>
          </div>
          <p className={styles.balance} style={lineStyle(lineCount + 1)}>
            結餘
            <strong className={balance < 0 ? styles.negative : styles.positive}>
              {balance < 0 ? '-' : '+'}{formatMoney(Math.abs(balance))}
            </strong>
          </p>

          {/* 預算：進度條＋剩餘＋每天可花，沒設定時只留一顆設定按鈕 */}
          <div className={styles.budget} style={lineStyle(lineCount + 2)}>
            <div className={styles.budgetHead}>
              <span>每月預算</span>
              {canEdit && !editingBudget && (
                <button type="button" className={styles.editButton} onClick={startEditing}>
                  <PencilIcon size={12} />{budget ? '修改' : '設定預算'}
                </button>
              )}
            </div>

            {editingBudget ? (
              <form className={styles.budgetForm} onSubmit={(event) => { void submitBudget(event); }}>
                <span className={styles.budgetPrefix}>NT$</span>
                <input
                  className={styles.budgetInput}
                  inputMode="numeric"
                  aria-label="每月預算"
                  placeholder="例如 8000，填 0 取消"
                  autoFocus
                  // 打開時全選原本的預算，直接打新數字就會取代，不用先刪
                  onFocus={(event) => event.target.select()}
                  value={draft}
                  disabled={saving}
                  onChange={(event) => setDraft(event.target.value.replace(/[^0-9]/g, '').slice(0, 8))}
                />
                <button type="button" className={styles.budgetCancel} disabled={saving} onClick={() => setEditingBudget(false)}>取消</button>
                <button type="submit" className={styles.budgetSave} disabled={saving}>{saving ? '儲存中…' : '儲存'}</button>
                {budgetError && <p className={styles.budgetError} role="alert">{budgetError}</p>}
              </form>
            ) : status ? (
              <>
                <div className={styles.meter} role="meter" aria-valuemin={0} aria-valuemax={status.budget} aria-valuenow={status.spent} aria-label="預算使用量">
                  <span
                    className={`${styles.meterFill} ${styles[`meter_${status.level}`]}`}
                    style={{ width: `${Math.min(status.ratio, 1) * 100}%` }}
                  />
                </div>
                <p className={styles.budgetText}>
                  <span>已用 <strong>{Math.round(status.ratio * 100)}%</strong>（{formatMoney(status.spent)} / {formatMoney(status.budget)}）</span>
                  <span>
                    {status.remaining >= 0
                      ? <>剩 <strong>{formatMoney(status.remaining)}</strong>{status.dailyAllowance !== null && <>，每天可花 <strong>{formatMoney(status.dailyAllowance)}</strong></>}</>
                      : <>超支 <strong className={styles.negative}>{formatMoney(-status.remaining)}</strong></>}
                  </span>
                </p>
              </>
            ) : (
              <p className={styles.budgetText}>還沒設定預算，設定後會顯示進度，用到 80% 時首頁也會提醒。</p>
            )}
          </div>

          {/* 條碼與店名只是裝飾，讓它更像一張真的收據 */}
          <div className={styles.footer} style={lineStyle(lineCount + 3)} aria-hidden="true">
            <span className={styles.barcode} />
            <span className={styles.thanks}>DAYMATE・謝謝光臨</span>
          </div>
        </article>
      </div>
    </section>
  );
}
