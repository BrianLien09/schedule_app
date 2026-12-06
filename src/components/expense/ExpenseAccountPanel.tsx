'use client';

import { useMemo } from 'react';
import {
  ACCOUNT_TYPE_LABELS,
  type ExpenseAccount,
  type ExpenseRecord,
} from '@/data/expenses';
import { BankIcon, CreditCardIcon, PencilIcon, PlusIcon, WalletIcon } from '@/components/shared/Icons';
import { EmptyState } from '@/components/shared/Loading';
import {
  creditCardStatus,
  formatMoney,
  monthDayLabel,
  needsPaymentReminder,
  recordsInMonth,
  shortDateLabel,
  summarizeRecords,
  type CreditCardStatus,
} from '@/utils/expenses';
import { monthKeyOf } from '@/utils/pickerDateTime';
import styles from './Expense.module.css';

// ========== 共用小元件 ==========

function AccountTypeIcon({ account }: { account: ExpenseAccount }) {
  if (account.type === 'credit') return <CreditCardIcon size={20} />;
  if (account.type === 'bank') return <BankIcon size={20} />;
  return <WalletIcon size={20} />;
}

/** 繳款狀態徽章：已繳、逾期、剩幾天，三種顏色一眼分得出輕重 */
function DueBadge({ status }: { status: CreditCardStatus }) {
  if (status.previous.amount <= 0) return <span className={`${styles.badge} ${styles.badgeMuted}`}>無需繳款</span>;
  if (status.previousPaid) return <span className={`${styles.badge} ${styles.badgeOk}`}>已繳清</span>;
  if (status.daysUntilDue < 0) return <span className={`${styles.badge} ${styles.badgeDanger}`}>已逾期 {-status.daysUntilDue} 天</span>;
  if (status.daysUntilDue === 0) return <span className={`${styles.badge} ${styles.badgeDanger}`}>今天截止</span>;
  return (
    <span className={`${styles.badge} ${status.daysUntilDue <= 7 ? styles.badgeWarn : styles.badgeMuted}`}>
      剩 {status.daysUntilDue} 天
    </span>
  );
}

interface CardStatusEntry {
  account: ExpenseAccount;
  status: CreditCardStatus;
}

/** 把每張信用卡的帳單狀態先算好，提醒條與帳戶卡片共用同一份結果 */
export function useCreditCardStatuses(accounts: ExpenseAccount[], records: ExpenseRecord[]): CardStatusEntry[] {
  return useMemo(() => {
    const today = new Date();
    return accounts.flatMap((account) => {
      const status = creditCardStatus(account, records, today);
      return status ? [{ account, status }] : [];
    });
  }, [accounts, records]);
}

// ========== 繳款提醒條 ==========

interface PaymentRemindersProps {
  entries: CardStatusEntry[];
  canEdit: boolean;
  onTogglePaid: (account: ExpenseAccount, statementDate: string) => void;
}

/** 放在記帳頁最上面：截止前 7 天或已逾期的卡片才出現，平常不佔空間 */
export function PaymentReminders({ entries, canEdit, onTogglePaid }: PaymentRemindersProps) {
  const due = entries.filter(({ status }) => needsPaymentReminder(status));
  if (due.length === 0) return null;

  return (
    <div className={`${styles.reminders} page-section-enter`} role="status">
      {due.map(({ account, status }) => (
        <div key={account.id} className={styles.reminder}>
          <span className={styles.reminderIcon}><CreditCardIcon size={18} /></span>
          <span className={styles.reminderText}>
            <strong>{account.name}</strong>
            {' '}{shortDateLabel(status.previous.dueDate)} 截止，已記錄 {formatMoney(status.previous.amount)}
          </span>
          <DueBadge status={status} />
          {canEdit && (
            <button type="button" className={styles.smallButton} onClick={() => onTogglePaid(account, status.previous.statementDate)}>
              標記已繳
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ========== 帳戶列表 ==========

interface ExpenseAccountPanelProps {
  accounts: ExpenseAccount[];
  records: ExpenseRecord[];
  statuses: CardStatusEntry[];
  canEdit: boolean;
  onAdd: () => void;
  onEdit: (account: ExpenseAccount) => void;
  onTogglePaid: (account: ExpenseAccount, statementDate: string) => void;
}

export default function ExpenseAccountPanel({ accounts, records, statuses, canEdit, onAdd, onEdit, onTogglePaid }: ExpenseAccountPanelProps) {
  // 銀行與電子支付沒有帳單週期，顯示本月從這個帳戶花出去的錢就夠用
  const thisMonth = useMemo(() => recordsInMonth(records, monthKeyOf(new Date())), [records]);

  return (
    <section className={`${styles.panel} page-section-enter page-section-enter-delay-1`} aria-label="帳戶與卡片">
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>帳戶與卡片</h2>
        {canEdit && (
          <button type="button" className={styles.smallButton} onClick={onAdd}>
            <PlusIcon size={16} />新增帳戶
          </button>
        )}
      </div>

      {accounts.length === 0 ? (
        <EmptyState
          compact
          icon={<CreditCardIcon size={36} />}
          title="還沒有帳戶"
          message="新增信用卡並填上結帳日、繳款截止日，就會自動算每期金額並提醒繳款"
          actionText={canEdit ? '新增第一個帳戶' : undefined}
          onAction={canEdit ? onAdd : undefined}
        />
      ) : (
        <div className={styles.accountGrid}>
          {accounts.map((account, index) => {
            const status = statuses.find((entry) => entry.account.id === account.id)?.status;
            const monthSpent = summarizeRecords(thisMonth.filter((record) => record.accountId === account.id)).expense;
            return (
              <article
                key={account.id}
                className={`${styles.accountCard} anim-enter`}
                style={{ animationDelay: `${Math.min(index, 6) * 50}ms` }}
              >
                <header className={styles.accountHeader}>
                  <span className={styles.accountIcon}><AccountTypeIcon account={account} /></span>
                  <span className={styles.accountTitle}>
                    <strong>{account.name}</strong>
                    <span>
                      {ACCOUNT_TYPE_LABELS[account.type]}
                      {status && `・每月 ${account.statementDay} 日結帳、${account.dueDay} 日繳款`}
                    </span>
                  </span>
                  {canEdit && (
                    <button type="button" className={styles.iconButton} aria-label={`編輯 ${account.name}`} onClick={() => onEdit(account)}>
                      <PencilIcon size={16} />
                    </button>
                  )}
                </header>

                {status ? (
                  <div className={styles.billGrid}>
                    <div className={styles.billBlock}>
                      <span className={styles.billLabel}>上期帳單・{monthDayLabel(status.previous.statementDate)} 結帳</span>
                      <strong className={styles.billAmount}>{formatMoney(Math.max(status.previous.amount, 0))}</strong>
                      <span className={styles.billMeta}>
                        {shortDateLabel(status.previous.dueDate)} 前繳款
                        <DueBadge status={status} />
                      </span>
                      {canEdit && status.previous.amount > 0 && (
                        <button
                          type="button"
                          className={`${styles.smallButton} ${status.previousPaid ? styles.smallButtonMuted : ''}`}
                          onClick={() => onTogglePaid(account, status.previous.statementDate)}
                        >
                          {status.previousPaid ? '取消已繳' : '標記已繳'}
                        </button>
                      )}
                    </div>
                    <div className={styles.billBlock}>
                      <span className={styles.billLabel}>本期累積・{status.daysUntilStatement} 天後結帳</span>
                      <strong className={styles.billAmount}>{formatMoney(Math.max(status.current.amount, 0))}</strong>
                      <span className={styles.billMeta}>
                        {monthDayLabel(status.current.start)}～{monthDayLabel(status.current.statementDate)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className={styles.billBlock}>
                    <span className={styles.billLabel}>本月從這裡支出</span>
                    <strong className={styles.billAmount}>{formatMoney(monthSpent)}</strong>
                  </div>
                )}

                {account.note && <p className={styles.accountNote}>{account.note}</p>}
              </article>
            );
          })}
        </div>
      )}

      <p className={styles.panelHint}>
        金額是這裡記在該帳戶的收支加總，沒記到的消費不會算進去。繳卡費時不用再記一筆支出，不然會重複計算。
      </p>
    </section>
  );
}
