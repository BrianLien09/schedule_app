import { useMemo } from 'react';
import {
  CASH_ACCOUNT_ID,
  hasBalance,
  type AccountTransfer,
  type ExpenseAccount,
  type ExpenseRecord,
} from '@/data/expenses';
import { accountBalance, cashBalance } from '@/utils/expenses';

interface AccountBalances {
  /** 有餘額的帳戶（銀行、電子支付），依建立順序 */
  payableAccounts: ExpenseAccount[];
  /** 現金餘額 */
  cash: number;
  /** 帳戶 id → 目前餘額；現金用空字串當 key */
  balances: Map<string, number>;
}

/**
 * 算出每個帳戶與現金的目前餘額
 *
 * 記帳頁的扣款提醒、資產頁的卡片與轉帳預覽都要用，抽成一個 hook，
 * 兩頁算法才會一致，不會一邊改了另一邊忘記。
 */
export function useAccountBalances(
  accounts: ExpenseAccount[],
  records: ExpenseRecord[],
  transfers: AccountTransfer[],
  cashOpeningBalance: number,
): AccountBalances {
  const payableAccounts = useMemo(() => accounts.filter((account) => hasBalance(account.type)), [accounts]);
  const cash = useMemo(
    () => cashBalance(cashOpeningBalance, records, transfers),
    [cashOpeningBalance, records, transfers],
  );
  const balances = useMemo(() => {
    const today = new Date();
    const map = new Map(payableAccounts.map((account) => [
      account.id,
      accountBalance(account, accounts, records, transfers, today),
    ]));
    map.set(CASH_ACCOUNT_ID, cash);
    return map;
  }, [payableAccounts, accounts, records, transfers, cash]);

  return { payableAccounts, cash, balances };
}
