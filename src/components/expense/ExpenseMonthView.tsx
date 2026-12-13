'use client';

import { useMemo, type CSSProperties } from 'react';
import {
  CASH_ACCOUNT_LABEL,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseCategory,
  type ExpenseRecord,
} from '@/data/expenses';
import { useCountUp } from '@/hooks/useCountUp';
import { EmptyState } from '@/components/shared/Loading';
import MonthStepper from '@/components/shared/pickers/MonthStepper';
import { ReceiptIcon } from '@/components/shared/Icons';
import { budgetStatus, formatMoney, groupRecordsByDate, recordsInMonth, shortDateLabel, summarizeRecords } from '@/utils/expenses';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import ExpenseReceipt from './ExpenseReceipt';
import styles from './Expense.module.css';

type ColorStyle = CSSProperties & Record<'--cat-color', string>;

interface ExpenseMonthViewProps {
  records: ExpenseRecord[];
  accounts: ExpenseAccount[];
  categories: ExpenseCategory[];
  monthKey: string;
  onMonthChange: (monthKey: string) => void;
  onSelectRecord: (record: ExpenseRecord) => void;
  /** 剛記下的那一筆，列表上會滑入並閃一下 */
  highlightId: string | null;
  printCount: number;
  budget: number;
  canEdit: boolean;
  onSaveBudget: (amount: number) => Promise<void>;
  onExport: (records: ExpenseRecord[]) => void;
  exporting: boolean;
}

export default function ExpenseMonthView({
  records,
  accounts,
  categories,
  monthKey,
  onMonthChange,
  onSelectRecord,
  highlightId,
  printCount,
  budget,
  canEdit,
  onSaveBudget,
  onExport,
  exporting,
}: ExpenseMonthViewProps) {
  // ========== 當月資料整理 ==========
  const monthRecords = useMemo(() => recordsInMonth(records, monthKey), [records, monthKey]);
  const groups = useMemo(() => groupRecordsByDate(monthRecords), [monthRecords]);
  const summary = useMemo(() => summarizeRecords(monthRecords), [monthRecords]);
  const budgetInfo = budgetStatus(budget, summary.expense, monthKey, new Date());
  const animatedSpent = useCountUp(summary.expense);

  const accountName = (id: string): string => {
    if (!id) return CASH_ACCOUNT_LABEL;
    return accounts.find((account) => account.id === id)?.name ?? '已刪除的帳戶';
  };

  // ========== 畫面 ==========
  return (
    <>
      {/*
        手機版的本月摘要：收據很長，手機一打開只想知道「這個月花多少、預算還剩多少」，
        所以先給一張小卡，明細緊接在後，收據移到最下面當月底回顧。桌面版收據就在旁邊看得到，不顯示這張。
      */}
      <section className={`${styles.mobileSummary} page-section-enter`} aria-label="本月摘要">
        <MonthStepper value={monthKey} onChange={onMonthChange} ariaLabel="切換月份" />
        <div className={styles.summaryNumbers}>
          <span className={styles.summaryLabel}>本月支出</span>
          <strong className={styles.summarySpent}>{formatMoney(animatedSpent)}</strong>
          <span className={styles.summaryMeta}>
            收入 <span className={styles.incomeText}>{formatMoney(summary.income)}</span>・{monthRecords.length} 筆
          </span>
        </div>
        {budgetInfo && (
          <div className={styles.summaryBudget}>
            <div className={styles.summaryMeter} aria-hidden="true">
              <span
                key={monthKey}
                className={`${styles.summaryMeterFill} ${styles[`summaryMeter_${budgetInfo.level}`]}`}
                style={{ width: `${Math.min(budgetInfo.ratio, 1) * 100}%` }}
              />
            </div>
            <p className={styles.summaryBudgetText}>
              {budgetInfo.level === 'over'
                ? <>超出預算 <strong className={styles.overText}>{formatMoney(-budgetInfo.remaining)}</strong></>
                : <>預算剩 <strong>{formatMoney(budgetInfo.remaining)}</strong>{budgetInfo.dailyAllowance !== null && `，每天約 ${formatMoney(budgetInfo.dailyAllowance)}`}</>}
            </p>
          </div>
        )}
      </section>

      <div className={`${styles.receiptSlot} page-section-enter page-section-enter-delay-2`}>
        <ExpenseReceipt
          records={monthRecords}
          categories={categories}
          monthKey={monthKey}
          onMonthChange={onMonthChange}
          printCount={printCount}
          budget={budget}
          canEdit={canEdit}
          onSaveBudget={onSaveBudget}
          onExport={() => onExport(monthRecords)}
          exporting={exporting}
        />
      </div>

      <section className={`${styles.panel} page-section-enter page-section-enter-delay-3`} aria-label="每筆明細">
        <h2 className={styles.panelTitle}>每筆明細</h2>

        {/* 月份切換時給 key，列表重新播進場動畫，看得出資料換了 */}
        <div key={monthKey} className={styles.monthBody}>
          {groups.length === 0 ? (
            <EmptyState compact icon={<ReceiptIcon size={36} />} title="這個月還沒有紀錄" message="在上方輸入金額、點一個分類就記好了" />
          ) : (
            <div className={styles.dayGroups}>
              {groups.map((group, index) => (
                <div key={group.date} className={`${styles.dayGroup} anim-enter`} style={{ '--i': Math.min(index, 8) } as CSSProperties}>
                  <div className={styles.dayHeader}>
                    <span>{shortDateLabel(group.date)}</span>
                    <span className={styles.dayTotal}>
                      {group.expense > 0 && <>支出 {formatMoney(group.expense)}</>}
                      {group.expense > 0 && group.income > 0 && '・'}
                      {group.income > 0 && <span className={styles.incomeText}>收入 {formatMoney(group.income)}</span>}
                    </span>
                  </div>
                  <ul className={styles.recordList}>
                    {group.records.map((record) => {
                      const category = findExpenseCategory(record.categoryId, categories);
                      const style: ColorStyle = { '--cat-color': category.color };
                      return (
                        <li key={record.id} className={record.id === highlightId ? styles.recordNew : undefined}>
                          <button type="button" className={styles.recordRow} style={style} onClick={() => onSelectRecord(record)}>
                            <span className={styles.recordIcon}>
                              <ExpenseCategoryIcon icon={category.icon} size={18} />
                            </span>
                            <span className={styles.recordText}>
                              <span className={styles.recordTitle}>{record.note || category.name}</span>
                              <span className={styles.recordMeta}>
                                {record.note ? `${category.name}・` : ''}{accountName(record.accountId)}
                              </span>
                            </span>
                            <span className={`${styles.recordAmount} ${record.kind === 'income' ? styles.incomeText : ''}`}>
                              {record.kind === 'income' ? '+' : '-'}{formatMoney(record.amount)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
