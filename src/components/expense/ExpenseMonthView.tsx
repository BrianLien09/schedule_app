'use client';

import { useMemo, type CSSProperties } from 'react';
import {
  CASH_ACCOUNT_LABEL,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseCategory,
  type ExpenseRecord,
} from '@/data/expenses';
import { EmptyState } from '@/components/shared/Loading';
import { ReceiptIcon } from '@/components/shared/Icons';
import { formatMoney, groupRecordsByDate, recordsInMonth, shortDateLabel } from '@/utils/expenses';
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

  const accountName = (id: string): string => {
    if (!id) return CASH_ACCOUNT_LABEL;
    return accounts.find((account) => account.id === id)?.name ?? '已刪除的帳戶';
  };

  // ========== 畫面 ==========
  return (
    <>
      <div className="page-section-enter page-section-enter-delay-2">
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
