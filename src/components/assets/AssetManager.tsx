'use client';

import { useMemo, useState } from 'react';
import { m } from 'motion/react';
import { useExpenseData } from '@/hooks/useExpenseData';
import { useStockHoldings } from '@/hooks/useStockHoldings';
import { useStockQuotes } from '@/hooks/useStockQuotes';
import { useHoldingPriceSync } from '@/hooks/useHoldingPriceSync';
import { useAccountBalances } from '@/hooks/useAccountBalances';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';
import {
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  type AccountTransfer,
  type AccountTransferInput,
  type ExpenseAccount,
} from '@/data/expenses';
import { LoadingSpinner } from '@/components/shared/Loading';
import DataReadError from '@/components/shared/DataReadError';
import { BankIcon, PlusIcon } from '@/components/shared/Icons';
import {
  accountBalance,
  balanceSeries,
  cashBalance,
  creditCardOutstanding,
  formatMoney,
  summarizePortfolio,
  transferDirection,
  type TransferDirection,
  valuateHolding,
  type BalancePoint,
} from '@/utils/expenses';
import { applyQuote } from '@/utils/stocks';
import { sumSeries, upcomingPayments } from '@/utils/ledger';
import { SPRING_SNAPPY } from '@/lib/motion';
import ExpenseAccountPanel, { useCreditCardStatuses } from '@/components/expense/ExpenseAccountPanel';
import { ASSET_COLORS, AssetSummary, type AssetSegment } from '@/components/expense/ExpenseAssetPanel';
import ExpenseAccountEditor from '@/components/expense/ExpenseAccountEditor';
import ExpenseTransferPanel from '@/components/expense/ExpenseTransferPanel';
import ExpenseTransferEditor from '@/components/expense/ExpenseTransferEditor';
import ExpenseCashEditor from '@/components/expense/ExpenseCashEditor';
import BalanceOutlook, { type OutlookRange } from './BalanceOutlook';
import StockSummaryCard from './StockSummaryCard';
import styles from '@/components/expense/Expense.module.css';
import assetStyles from './Assets.module.css';

/** 帳戶編輯彈窗的開關狀態：null 關閉、'new' 新增、帳戶物件代表編輯 */
type AccountDialog = null | 'new' | ExpenseAccount;

/** 轉帳彈窗：new 可以帶預先選好的帳戶與金額，或是編輯一筆舊的 */
type TransferDialog = null | { kind: 'new'; direction?: TransferDirection; from?: string; to?: string; amount?: number } | { kind: 'edit'; transfer: AccountTransfer };

/** 存好轉帳後的提示，依方向換說法 */
const DONE_TEXT: Record<TransferDirection, string> = { own: '已轉帳', in: '已收到', out: '已轉出' };

/** 帳戶卡片的小走勢看幾天：一個月剛好涵蓋一次發薪與卡費扣款 */
const SPARK_DAYS = 30;

/** 資產分布圖最多分開畫幾個帳戶，再多就併成「其他帳戶」，顏色才不會不夠用 */
const MAX_ACCOUNT_SEGMENTS = ASSET_COLORS.accounts.length;

/**
 * 資產頁
 *
 * 從記帳頁拆出來：記帳頁專心「記一筆、看花在哪」，這頁管「錢放在哪、有多少」。
 * 資料跟記帳共用同一組 Firestore collection（帳戶、轉帳、記帳紀錄），
 * 因為餘額要用記帳紀錄算，所以兩頁讀的是同一份資料，不會不同步。
 * 全部排在同一頁由上往下看：總共多少 → 接下來要扣多少 → 各帳戶 → 轉帳，不用切分頁。
 */
export default function AssetManager() {
  // ========== 資料與共用服務 ==========
  const {
    records,
    accounts,
    transfers,
    settings,
    loading,
    loadError,
    canEdit,
    saveAccount,
    deleteAccount,
    togglePaidStatement,
    saveTransfer,
    deleteTransfer,
    setCashBalance,
  } = useExpenseData();
  const stocks = useStockHoldings();
  const stockSymbols = useMemo(() => [...new Set(stocks.holdings.map((item) => item.symbol))], [stocks.holdings]);
  // 淨資產包含股票，這頁也要抓報價，數字才會跟股票頁對得起來
  const live = useStockQuotes(stockSymbols, true);
  useHoldingPriceSync(stocks.holdings, live.quotes, canEdit, stocks.syncPrice);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const statuses = useCreditCardStatuses(accounts, records);
  const { payableAccounts, cash, balances } = useAccountBalances(
    accounts,
    records,
    transfers,
    settings.cashOpeningBalance,
  );

  // ========== 畫面狀態 ==========
  const [range, setRange] = useState<OutlookRange>('30');
  const [accountDialog, setAccountDialog] = useState<AccountDialog>(null);
  const [transferDialog, setTransferDialog] = useState<TransferDialog>(null);
  const [editingCash, setEditingCash] = useState(false);
  const [transferHighlight, setTransferHighlight] = useState<string | null>(null);

  // ========== 圖表資料 ==========
  const series = useMemo(() => {
    const map = new Map<string, BalancePoint[]>();
    const days = Number(range);
    const today = new Date();
    map.set(CASH_ACCOUNT_ID, balanceSeries(
      (dayRecords, dayTransfers) => cashBalance(settings.cashOpeningBalance, dayRecords, dayTransfers),
      records,
      transfers,
      today,
      days,
    ));
    for (const account of payableAccounts) {
      map.set(account.id, balanceSeries(
        (dayRecords, dayTransfers, day) => accountBalance(account, accounts, dayRecords, dayTransfers, day),
        records,
        transfers,
        today,
        days,
      ));
    }
    return map;
  }, [range, payableAccounts, accounts, records, transfers, settings.cashOpeningBalance]);
  const totalSeries = useMemo(() => sumSeries([...series.values()]), [series]);
  const sparkSeries = useMemo(
    () => new Map([...series].map(([id, points]) => [id, points.slice(-SPARK_DAYS)])),
    [series],
  );
  const payments = useMemo(() => upcomingPayments(statuses, balances, new Date()), [statuses, balances]);

  // 卡片底色跟資產分布條同一組，看到顏色就對得起來是哪個帳戶
  const accountColors = useMemo(() => new Map<string, string>([
    [CASH_ACCOUNT_ID, ASSET_COLORS.cash],
    ...payableAccounts.map((account, index): [string, string] => [account.id, ASSET_COLORS.accounts[index] ?? ASSET_COLORS.other]),
  ]), [payableAccounts]);

  const assetTotals = useMemo(() => {
    const stockValue = summarizePortfolio(
      stocks.holdings.map((holding) => valuateHolding(applyQuote(holding, live.quotes.get(holding.symbol)))),
    ).value;
    const segments: AssetSegment[] = [{ key: 'cash', label: CASH_ACCOUNT_LABEL, value: cash, color: ASSET_COLORS.cash }];
    payableAccounts.forEach((account, index) => {
      const value = balances.get(account.id) ?? 0;
      if (index < MAX_ACCOUNT_SEGMENTS) {
        segments.push({ key: account.id, label: account.name, value, color: ASSET_COLORS.accounts[index] });
        return;
      }
      const other = segments.find((segment) => segment.key === 'other');
      if (other) other.value += value;
      else segments.push({ key: 'other', label: '其他帳戶', value, color: ASSET_COLORS.other });
    });
    segments.push({ key: 'stocks', label: '股票', value: stockValue, color: ASSET_COLORS.stocks });
    return {
      segments,
      cash: [...balances.values()].reduce((sum, value) => sum + value, 0),
      stocks: stockValue,
      creditDebt: statuses.reduce((sum, { status }) => sum + creditCardOutstanding(status), 0),
    };
  }, [balances, cash, payableAccounts, stocks.holdings, live.quotes, statuses]);

  // ========== 事件處理：帳戶 ==========
  const handleDeleteAccount = async (account: ExpenseAccount): Promise<boolean> => {
    const confirmed = await confirm({
      title: '刪除帳戶',
      message: `確定要刪除「${account.name}」嗎？已記在這個帳戶的紀錄會保留，但會顯示為已刪除的帳戶。`,
      confirmText: '刪除',
      danger: true,
    });
    if (!confirmed) return false;
    await deleteAccount(account.id);
    toast.success('帳戶已刪除');
    return true;
  };

  const handleTogglePaid = (account: ExpenseAccount, statementDate: string): void => {
    const wasPaid = account.paidStatements.includes(statementDate);
    togglePaidStatement(account, statementDate)
      .then(() => toast.success(wasPaid ? '已改回未繳' : `${account.name} 已標記繳清`))
      .catch(() => toast.error('更新失敗，請稍後再試'));
  };

  // ========== 事件處理：轉帳 ==========
  const handleSaveTransfer = async (input: AccountTransferInput, existing?: AccountTransfer): Promise<void> => {
    const id = await saveTransfer(input, existing);
    setTransferHighlight(id);
    toast.success(existing ? '轉帳已更新' : `${DONE_TEXT[transferDirection(input)]} ${formatMoney(input.amount)}`);
  };

  const handleDeleteTransfer = async (transfer: AccountTransfer): Promise<boolean> => {
    const confirmed = await confirm({
      title: '刪除轉帳',
      message: `確定要刪除這筆 ${formatMoney(transfer.amount)} 的轉帳嗎？帳戶餘額會改回轉帳前。`,
      confirmText: '刪除',
      danger: true,
    });
    if (!confirmed) return false;
    await deleteTransfer(transfer.id);
    toast.success('轉帳已刪除');
    return true;
  };

  // ========== 載入中 ==========
  if (loading || stocks.loading) {
    return (
      <div key="loading" className={styles.container}>
        <LoadingSpinner text="正在整理資產..." />
      </div>
    );
  }

  // ========== 主要畫面 ==========
  return (
    <div key="content" className={`${styles.container} ${styles.containerWide}`}>
      <DataReadError message={loadError} />
      <DataReadError message={stocks.loadError} />

      <header className={`${styles.pageHeader} page-section-enter`}>
        <h1 className={`hide-on-mobile ${styles.pageTitle}`}>資產</h1>
        {canEdit && (
          <div className={assetStyles.headerActions}>
            <m.button
              type="button"
              className={`${styles.smallButton} ${styles.smallButtonMuted}`}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={() => setTransferDialog({ kind: 'new' })}
            >
              <BankIcon size={16} />轉帳
            </m.button>
            <m.button
              type="button"
              className={styles.smallButton}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={() => setAccountDialog('new')}
            >
              <PlusIcon size={16} />新增帳戶
            </m.button>
          </div>
        )}
      </header>

      <div className={styles.stack}>
        <div className={assetStyles.top}>
          <div className={assetStyles.column}>
            <AssetSummary {...assetTotals} />
            <StockSummaryCard holdings={stocks.holdings} live={live} />
          </div>
          <BalanceOutlook
            past={totalSeries}
            payments={payments}
            accounts={accounts}
            range={range}
            canEdit={canEdit}
            onRangeChange={setRange}
            onMarkPaid={(payment) => handleTogglePaid(payment.card, payment.statementDate)}
            onTopUp={(payment) => setTransferDialog({
              kind: 'new',
              // 從餘額最多的其他帳戶轉，最有可能夠付
              from: [...balances]
                .filter(([id]) => id !== payment.payFrom)
                .sort((a, b) => b[1] - a[1])[0]?.[0],
              to: payment.payFrom ?? undefined,
              amount: payment.shortage,
            })}
          />
        </div>

        <ExpenseAccountPanel
          accounts={accounts}
          records={records}
          statuses={statuses}
          balances={balances}
          cashBalance={cash}
          series={sparkSeries}
          canEdit={canEdit}
          onAdd={() => setAccountDialog('new')}
          onEdit={setAccountDialog}
          onEditCash={() => setEditingCash(true)}
          colors={accountColors}
          onTransfer={(from) => setTransferDialog({ kind: 'new', from })}
          onReceive={(to) => setTransferDialog({ kind: 'new', direction: 'in', to })}
          onTogglePaid={handleTogglePaid}
        />

        <ExpenseTransferPanel
          transfers={transfers}
          accounts={accounts}
          canEdit={canEdit}
          highlightId={transferHighlight}
          onAdd={() => setTransferDialog({ kind: 'new' })}
          onEdit={(transfer) => setTransferDialog({ kind: 'edit', transfer })}
        />
      </div>

      {accountDialog && (
        <ExpenseAccountEditor
          account={accountDialog === 'new' ? undefined : accountDialog}
          balance={accountDialog === 'new' ? null : balances.get(accountDialog.id) ?? null}
          payableAccounts={payableAccounts.filter((account) => accountDialog === 'new' || account.id !== accountDialog.id)}
          canEdit={canEdit}
          onSave={async (input, existing) => {
            await saveAccount(input, existing);
            toast.success(existing ? '帳戶已更新' : '帳戶已新增');
          }}
          onDelete={handleDeleteAccount}
          onClose={() => setAccountDialog(null)}
        />
      )}

      {transferDialog && (
        <ExpenseTransferEditor
          transfer={transferDialog.kind === 'edit' ? transferDialog.transfer : undefined}
          transfers={transfers}
          initialDirection={transferDialog.kind === 'new' ? transferDialog.direction : undefined}
          initialFrom={transferDialog.kind === 'new' ? transferDialog.from : undefined}
          initialTo={transferDialog.kind === 'new' ? transferDialog.to : undefined}
          initialAmount={transferDialog.kind === 'new' ? transferDialog.amount : undefined}
          balanceAccounts={payableAccounts}
          accounts={accounts}
          balances={balances}
          canEdit={canEdit}
          onSave={handleSaveTransfer}
          onDelete={handleDeleteTransfer}
          onClose={() => setTransferDialog(null)}
        />
      )}

      {editingCash && (
        <ExpenseCashEditor
          balance={cash}
          canEdit={canEdit}
          onSave={async (target) => {
            await setCashBalance(target);
            toast.success(`現金餘額設為 ${formatMoney(target)}`);
          }}
          onClose={() => setEditingCash(false)}
        />
      )}
    </div>
  );
}
