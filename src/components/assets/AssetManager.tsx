'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useExpenseData } from '@/hooks/useExpenseData';
import { useStockHoldings } from '@/hooks/useStockHoldings';
import { useAccountBalances } from '@/hooks/useAccountBalances';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';
import {
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  STOCK_ACCOUNT_ID,
  type AccountTransfer,
  type AccountTransferInput,
  type ExpenseAccount,
  type StockHolding,
  type StockHoldingInput,
} from '@/data/expenses';
import { LoadingSpinner } from '@/components/shared/Loading';
import DataReadError from '@/components/shared/DataReadError';
import { EditorSegmented } from '@/components/shared/EditorForm';
import { BankIcon, PlusIcon, TrendingUpIcon } from '@/components/shared/Icons';
import {
  accountBalance,
  balanceSeries,
  cashBalance,
  creditCardOutstanding,
  formatMoney,
  summarizePortfolio,
  valuateHolding,
  type BalancePoint,
} from '@/utils/expenses';
import { localDateKey } from '@/utils/agenda';
import { SPRING_SNAPPY, tabContent } from '@/lib/motion';
import ExpenseAccountPanel, { PaymentReminders, useCreditCardStatuses } from '@/components/expense/ExpenseAccountPanel';
import { ASSET_COLORS, AssetSummary, StockPanel, type AssetSegment } from '@/components/expense/ExpenseAssetPanel';
import ExpenseAccountEditor from '@/components/expense/ExpenseAccountEditor';
import ExpenseStockEditor from '@/components/expense/ExpenseStockEditor';
import ExpenseTransferPanel from '@/components/expense/ExpenseTransferPanel';
import ExpenseTransferEditor from '@/components/expense/ExpenseTransferEditor';
import ExpenseCashEditor from '@/components/expense/ExpenseCashEditor';
import styles from '@/components/expense/Expense.module.css';

type AssetTab = 'overview' | 'accounts' | 'transfers' | 'stocks';

const TAB_OPTIONS: { value: AssetTab; label: string }[] = [
  { value: 'overview', label: '總覽' },
  { value: 'accounts', label: '帳戶' },
  { value: 'transfers', label: '轉帳' },
  { value: 'stocks', label: '股票' },
];

/** 帳戶編輯彈窗的開關狀態：null 關閉、'new' 新增、帳戶物件代表編輯 */
type AccountDialog = null | 'new' | ExpenseAccount;

/** 持股編輯彈窗，規則同上 */
type StockDialog = null | 'new' | StockHolding;

/** 轉帳彈窗：new 帶著預先選好的轉出帳戶，或是編輯一筆舊的 */
type TransferDialog = null | { kind: 'new'; from?: string } | { kind: 'edit'; transfer: AccountTransfer };

/** 走勢圖看幾天：一個月剛好涵蓋一次發薪與卡費扣款 */
const SERIES_DAYS = 30;

/** 資產分布圖最多分開畫幾個帳戶，再多就併成「其他帳戶」，顏色才不會不夠用 */
const MAX_ACCOUNT_SEGMENTS = ASSET_COLORS.accounts.length;

/**
 * 資產頁
 *
 * 從記帳頁拆出來：記帳頁專心「記一筆、看花在哪」，這頁管「錢放在哪、有多少」。
 * 資料跟記帳共用同一組 Firestore collection（帳戶、轉帳、記帳紀錄），
 * 因為餘額要用記帳紀錄算，所以兩頁讀的是同一份資料，不會不同步。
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
  const [tab, setTab] = useState<AssetTab>('overview');
  const [accountDialog, setAccountDialog] = useState<AccountDialog>(null);
  const [stockDialog, setStockDialog] = useState<StockDialog>(null);
  const [transferDialog, setTransferDialog] = useState<TransferDialog>(null);
  const [editingCash, setEditingCash] = useState(false);
  const [transferHighlight, setTransferHighlight] = useState<string | null>(null);

  // ========== 圖表資料 ==========
  // 近 30 天每日餘額要對每個帳戶重算 30 次，只在「帳戶」分頁才算
  const series = useMemo(() => {
    const map = new Map<string, BalancePoint[]>();
    if (tab !== 'accounts') return map;
    const today = new Date();
    map.set(CASH_ACCOUNT_ID, balanceSeries(
      (dayRecords, dayTransfers) => cashBalance(settings.cashOpeningBalance, dayRecords, dayTransfers),
      records,
      transfers,
      today,
      SERIES_DAYS,
    ));
    for (const account of payableAccounts) {
      map.set(account.id, balanceSeries(
        (dayRecords, dayTransfers, day) => accountBalance(account, accounts, dayRecords, dayTransfers, day),
        records,
        transfers,
        today,
        SERIES_DAYS,
      ));
    }
    return map;
  }, [tab, payableAccounts, accounts, records, transfers, settings.cashOpeningBalance]);

  const assetTotals = useMemo(() => {
    const stockValue = summarizePortfolio(stocks.holdings.map(valuateHolding)).value;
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
  }, [balances, cash, payableAccounts, stocks.holdings, statuses]);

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
    toast.success(existing ? '轉帳已更新' : `已轉帳 ${formatMoney(input.amount)}`);
  };

  const handleDeleteTransfer = async (transfer: AccountTransfer): Promise<boolean> => {
    const confirmed = await confirm({
      title: '刪除轉帳',
      message: `確定要刪除這筆 ${formatMoney(transfer.amount)} 的轉帳嗎？兩邊的餘額會改回轉帳前。`,
      confirmText: '刪除',
      danger: true,
    });
    if (!confirmed) return false;
    await deleteTransfer(transfer.id);
    toast.success('轉帳已刪除');
    return true;
  };

  // ========== 事件處理：股票 ==========
  // 新增持股時選了扣款帳戶，就順便記一筆轉帳到股票交割，銀行餘額才會跟著少
  const handleSaveHolding = async (
    input: StockHoldingInput,
    existing: StockHolding | undefined,
    payFromId: string | null,
  ): Promise<void> => {
    await stocks.saveHolding(input, existing);
    if (payFromId !== null) {
      await saveTransfer({
        fromAccountId: payFromId,
        toAccountId: STOCK_ACCOUNT_ID,
        amount: Math.round(input.shares * input.avgCost),
        date: localDateKey(new Date()),
        note: `買進 ${input.symbol.trim().toUpperCase()} ${input.name.trim()}`,
      });
    }
    toast.success(existing ? '持股已更新' : '持股已新增');
  };

  const handleDeleteHolding = async (holding: StockHolding): Promise<boolean> => {
    const confirmed = await confirm({
      title: '刪除持股',
      message: `確定要刪除「${holding.symbol} ${holding.name}」嗎？`,
      confirmText: '刪除',
      danger: true,
    });
    if (!confirmed) return false;
    await stocks.deleteHolding(holding.id);
    toast.success('持股已刪除');
    return true;
  };

  // ========== 載入中 ==========
  if (loading) {
    return (
      <div key="loading" className={styles.container}>
        <LoadingSpinner text="正在整理資產..." />
      </div>
    );
  }

  // 總覽頁的快捷按鈕：最常做的三件事一鍵開彈窗，不用先切分頁
  const quickActions = [
    { key: 'transfer', label: '轉帳', Icon: BankIcon, onClick: () => setTransferDialog({ kind: 'new' }) },
    { key: 'account', label: '新增帳戶', Icon: PlusIcon, onClick: () => setAccountDialog('new') },
    { key: 'stock', label: '新增持股', Icon: TrendingUpIcon, onClick: () => setStockDialog('new') },
  ];

  // ========== 主要畫面 ==========
  return (
    <div key="content" className={styles.container}>
      <DataReadError message={loadError} />
      <DataReadError message={stocks.loadError} />

      <header className={`${styles.pageHeader} page-section-enter`}>
        <h1 className={styles.pageTitle}>資產</h1>
        <EditorSegmented value={tab} options={TAB_OPTIONS} ariaLabel="切換資產頁面" size="compact" animated onChange={setTab} />
      </header>

      {/* 分頁切換：舊內容淡出、新內容淡入上升，mode="wait" 避免兩頁疊在一起 */}
      <AnimatePresence mode="wait" initial={false}>
        {tab === 'overview' ? (
          <m.div key="overview" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
            <PaymentReminders
              entries={statuses}
              accounts={accounts}
              balances={balances}
              canEdit={canEdit}
              onTogglePaid={handleTogglePaid}
            />
            <AssetSummary {...assetTotals} />
            {canEdit && (
              <div className={styles.quickActions}>
                {quickActions.map(({ key, label, Icon, onClick }) => (
                  <m.button
                    key={key}
                    type="button"
                    className={styles.quickAction}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    onClick={onClick}
                  >
                    <span className={styles.quickActionIcon}><Icon size={20} /></span>
                    {label}
                  </m.button>
                ))}
              </div>
            )}
          </m.div>
        ) : tab === 'accounts' ? (
          <m.div key="accounts" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
            <ExpenseAccountPanel
              accounts={accounts}
              records={records}
              statuses={statuses}
              balances={balances}
              cashBalance={cash}
              series={series}
              canEdit={canEdit}
              onAdd={() => setAccountDialog('new')}
              onEdit={setAccountDialog}
              onEditCash={() => setEditingCash(true)}
              onTransfer={(from) => setTransferDialog({ kind: 'new', from })}
              onTogglePaid={handleTogglePaid}
            />
          </m.div>
        ) : tab === 'transfers' ? (
          <m.div key="transfers" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
            <ExpenseTransferPanel
              transfers={transfers}
              accounts={accounts}
              canEdit={canEdit}
              highlightId={transferHighlight}
              onAdd={() => setTransferDialog({ kind: 'new' })}
              onEdit={(transfer) => setTransferDialog({ kind: 'edit', transfer })}
            />
          </m.div>
        ) : (
          <m.div key="stocks" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
            <StockPanel
              holdings={stocks.holdings}
              canEdit={canEdit}
              onAdd={() => setStockDialog('new')}
              onEdit={setStockDialog}
            />
          </m.div>
        )}
      </AnimatePresence>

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

      {stockDialog && (
        <ExpenseStockEditor
          holding={stockDialog === 'new' ? undefined : stockDialog}
          payOptions={[
            { id: CASH_ACCOUNT_ID, label: CASH_ACCOUNT_LABEL },
            ...payableAccounts.map((account) => ({ id: account.id, label: account.name })),
          ]}
          canEdit={canEdit}
          onSave={handleSaveHolding}
          onDelete={handleDeleteHolding}
          onClose={() => setStockDialog(null)}
        />
      )}

      {transferDialog && (
        <ExpenseTransferEditor
          transfer={transferDialog.kind === 'edit' ? transferDialog.transfer : undefined}
          initialFrom={transferDialog.kind === 'new' ? transferDialog.from : undefined}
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
