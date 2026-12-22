'use client';

import { useMemo } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  ACCOUNT_TYPE_LABELS,
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  type ExpenseAccount,
  type ExpenseRecord,
} from '@/data/expenses';
import { BankIcon, CreditCardIcon, PlusIcon, WalletIcon } from '@/components/shared/Icons';
import { EmptyState } from '@/components/shared/Loading';
import {
  creditCardStatus,
  formatMoney,
  needsPaymentReminder,
  recordsInMonth,
  shortDateLabel,
  summarizeRecords,
  type BalancePoint,
  type CreditCardStatus,
} from '@/utils/expenses';
import { monthKeyOf } from '@/utils/pickerDateTime';
import { SPRING_SNAPPY, staggerContainer } from '@/lib/motion';
import DueBadge from './DueBadge';
import { BalanceCard, CreditCard } from './AccountCard';
import styles from './Expense.module.css';
import cardStyles from './AccountCard.module.css';

// ========== 信用卡狀態 ==========

export interface CardStatusEntry {
  account: ExpenseAccount;
  status: CreditCardStatus;
}

/** 自動扣繳的卡，上期還沒扣、扣款帳戶餘額又不夠付，就要提醒先轉帳進去 */
export function isAutopayShort(entry: CardStatusEntry, balances: Map<string, number>): boolean {
  const { account, status } = entry;
  if (!status.autopay || status.previousPaid || status.previous.amount <= 0 || !account.autopayAccountId) return false;
  return (balances.get(account.autopayAccountId) ?? 0) < status.previous.amount;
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
  accounts: ExpenseAccount[];
  balances: Map<string, number>;
  canEdit: boolean;
  onTogglePaid: (account: ExpenseAccount, statementDate: string) => void;
}

/**
 * 放在記帳頁最上面：截止前 7 天或已逾期的卡片才出現，平常不佔空間
 *
 * 自動扣繳的卡不用提醒繳款，只有在扣款帳戶餘額不夠時才跳出來，提醒先轉錢進去。
 */
export function PaymentReminders({ entries, accounts, balances, canEdit, onTogglePaid }: PaymentRemindersProps) {
  const due = entries.filter(({ status }) => needsPaymentReminder(status));
  const short = entries.filter((entry) => isAutopayShort(entry, balances) && entry.status.daysUntilDue <= 7);
  if (due.length === 0 && short.length === 0) return null;

  const accountName = (id: string | null): string => accounts.find((item) => item.id === id)?.name ?? '扣款帳戶';

  return (
    <div className={`${styles.reminders} page-section-enter`} role="status">
      {short.map(({ account, status }) => (
        <div key={`short-${account.id}`} className={styles.reminder}>
          <span className={styles.reminderIcon}><BankIcon size={18} /></span>
          <span className={styles.reminderText}>
            <strong>{account.name}</strong>
            {' '}{shortDateLabel(status.previous.dueDate)} 會從 {accountName(account.autopayAccountId)} 扣 {formatMoney(status.previous.amount)}，
            目前餘額只有 {formatMoney(balances.get(account.autopayAccountId ?? '') ?? 0)}
          </span>
          <span className={`${styles.badge} ${styles.badgeDanger}`}>餘額不足</span>
        </div>
      ))}
      {due.map(({ account, status }) => (
        <div key={account.id} className={styles.reminder}>
          <span className={styles.reminderIcon}><CreditCardIcon size={18} /></span>
          <span className={styles.reminderText}>
            <strong>{account.name}</strong>
            {' '}{shortDateLabel(status.previous.dueDate)} 截止，已記錄 {formatMoney(status.previous.amount)}
          </span>
          <DueBadge status={status} autopayShort={false} />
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
  balances: Map<string, number>;
  cashBalance: number;
  /** 帳戶 id → 近 30 天每日餘額；現金用空字串當 key */
  series: Map<string, BalancePoint[]>;
  onEditCash: () => void;
  /** 從某個帳戶發起轉帳，預先選好轉出 */
  onTransfer: (fromAccountId: string) => void;
  /** 別人轉錢進這個帳戶，預先選好轉入 */
  onReceive: (toAccountId: string) => void;
  /** 帳戶 id → 代表色，跟上面的資產分布條同一組；現金用空字串當 key */
  colors: Map<string, string>;
  canEdit: boolean;
  onAdd: () => void;
  onEdit: (account: ExpenseAccount) => void;
  onTogglePaid: (account: ExpenseAccount, statementDate: string) => void;
}

export default function ExpenseAccountPanel({
  accounts,
  records,
  statuses,
  balances,
  cashBalance,
  series,
  canEdit,
  onAdd,
  onEdit,
  onEditCash,
  onTransfer,
  onReceive,
  colors,
  onTogglePaid,
}: ExpenseAccountPanelProps) {
  // 銀行與電子支付沒有帳單週期，顯示本月從這個帳戶花出去的錢就夠用
  const thisMonth = useMemo(() => recordsInMonth(records, monthKeyOf(new Date())), [records]);
  const monthSpentOf = (id: string): number => summarizeRecords(thisMonth.filter((record) => record.accountId === id)).expense;

  // 卡片上的小按鈕共用同一組按壓回饋
  const tapProps = { whileTap: { scale: 0.95 }, transition: SPRING_SNAPPY };

  return (
    <section className={`${styles.panel} page-section-enter page-section-enter-delay-1`} aria-label="帳戶與卡片">
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>帳戶與卡片</h2>
        {canEdit && (
          <m.button type="button" className={styles.smallButton} onClick={onAdd} {...tapProps}>
            <PlusIcon size={16} />新增帳戶
          </m.button>
        )}
      </div>

      <m.div className={cardStyles.grid} variants={staggerContainer} initial="hidden" animate="show">
        {/* 現金不是帳戶文件，但提款、找零都會動到，固定放第一張 */}
        <BalanceCard
          name={CASH_ACCOUNT_LABEL}
          typeLabel="錢包裡的錢"
          icon={<WalletIcon size={20} />}
          color={colors.get(CASH_ACCOUNT_ID)}
          balance={cashBalance}
          points={series.get(CASH_ACCOUNT_ID) ?? []}
          monthSpent={monthSpentOf(CASH_ACCOUNT_ID)}
          canEdit={canEdit}
          onEdit={onEditCash}
          onTransfer={() => onTransfer(CASH_ACCOUNT_ID)}
          onReceive={() => onReceive(CASH_ACCOUNT_ID)}
        />

        {/* 新增、刪除帳戶時靠 layout 讓其他卡片補位 */}
        <AnimatePresence>
          {accounts.map((account) => {
            const entry = statuses.find((item) => item.account.id === account.id);
            if (entry) {
              return (
                <CreditCard
                  key={account.id}
                  entry={entry}
                  autopayName={accounts.find((item) => item.id === account.autopayAccountId)?.name}
                  autopayShort={isAutopayShort(entry, balances)}
                  canEdit={canEdit}
                  onEdit={() => onEdit(account)}
                  onTogglePaid={() => onTogglePaid(account, entry.status.previous.statementDate)}
                />
              );
            }
            return (
              <BalanceCard
                key={account.id}
                name={account.name}
                typeLabel={ACCOUNT_TYPE_LABELS[account.type]}
                icon={account.type === 'bank' ? <BankIcon size={20} /> : <WalletIcon size={20} />}
                color={colors.get(account.id)}
                balance={balances.get(account.id) ?? 0}
                points={series.get(account.id) ?? []}
                monthSpent={monthSpentOf(account.id)}
                note={account.note}
                canEdit={canEdit}
                onEdit={() => onEdit(account)}
                onTransfer={() => onTransfer(account.id)}
                onReceive={() => onReceive(account.id)}
              />
            );
          })}
        </AnimatePresence>
      </m.div>

      {accounts.length === 0 && (
        <EmptyState
          compact
          icon={<CreditCardIcon size={36} />}
          title="還沒有銀行帳戶或信用卡"
          message="新增銀行帳戶填上目前餘額，再新增信用卡設定結帳日與自動扣繳帳戶，餘額和卡費就會自動算好"
          actionText={canEdit ? '新增第一個帳戶' : undefined}
          onAction={canEdit ? onAdd : undefined}
        />
      )}

      <p className={styles.panelHint}>
        餘額＝你填的餘額＋之後記在該帳戶的收支與轉帳－自動扣繳的卡費，沒記到的消費不會算進去。繳卡費時不用再記一筆支出，不然會重複計算。
      </p>
    </section>
  );
}
