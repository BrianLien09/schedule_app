'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useExpenseData } from '@/hooks/useExpenseData';
import { useStockHoldings } from '@/hooks/useStockHoldings';
import { useStockQuotes } from '@/hooks/useStockQuotes';
import { useStockWatchlist } from '@/hooks/useStockWatchlist';
import { useStockSparks } from '@/hooks/useStockCharts';
import { useAccountBalances } from '@/hooks/useAccountBalances';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';
import {
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  NO_PAY_ACCOUNT_ID,
  UNGROUPED_ID,
  STOCK_ACCOUNT_ID,
  type AccountTransfer,
  type AccountTransferInput,
  type ExpenseAccount,
  type StockHolding,
  type StockHoldingInput,
  type StockWatch,
  type StockWatchGroup,
  type StockWatchInput,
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
import {
  applyQuote,
  buildWatchSections,
  needsPriceSync,
  type StockListEntry,
  type StockMarket,
  type WatchItem,
} from '@/utils/stocks';
import { localDateKey } from '@/utils/agenda';
import { SPRING_SNAPPY, tabContent } from '@/lib/motion';
import ExpenseAccountPanel, { PaymentReminders, useCreditCardStatuses } from '@/components/expense/ExpenseAccountPanel';
import { ASSET_COLORS, AssetSummary, type AssetSegment } from '@/components/expense/ExpenseAssetPanel';
import StockPortfolio from '@/components/expense/StockPortfolio';
import StockWatchPanel from '@/components/expense/StockWatchPanel';
import StockWatchEditor from '@/components/expense/StockWatchEditor';
import StockDetailSheet from '@/components/expense/StockDetailSheet';
import StockWatchGroupManager from '@/components/expense/StockWatchGroupManager';
import ExpenseAccountEditor from '@/components/expense/ExpenseAccountEditor';
import ExpenseStockEditor, { type PayOption } from '@/components/expense/ExpenseStockEditor';
import ExpenseTransferPanel from '@/components/expense/ExpenseTransferPanel';
import ExpenseTransferEditor from '@/components/expense/ExpenseTransferEditor';
import ExpenseCashEditor from '@/components/expense/ExpenseCashEditor';
import styles from '@/components/expense/Expense.module.css';

type AssetTab = 'overview' | 'accounts' | 'transfers' | 'stocks' | 'watch';

const TAB_OPTIONS: { value: AssetTab; label: string }[] = [
  { value: 'overview', label: '總覽' },
  { value: 'accounts', label: '帳戶' },
  { value: 'transfers', label: '轉帳' },
  { value: 'stocks', label: '股票' },
  { value: 'watch', label: '關注' },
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
    saveSettings,
  } = useExpenseData();
  const stocks = useStockHoldings();
  const watch = useStockWatchlist();
  // 持股＋關注一起查，一次請求就拿到兩個分頁要的報價
  const stockSymbols = useMemo(
    () => [...new Set([...stocks.holdings, ...watch.watchlist].map((item) => item.symbol))],
    [stocks.holdings, watch.watchlist],
  );
  // 關注頁的分段：庫存（持股自動帶入）→ 自訂群組 → 未分組
  const watchSections = useMemo(
    () => buildWatchSections(stocks.holdings, watch.watchlist, settings.stockWatchGroups),
    [stocks.holdings, watch.watchlist, settings.stockWatchGroups],
  );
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
  const [watchDialog, setWatchDialog] = useState<WatchItem | null>(null);
  const [detailItem, setDetailItem] = useState<WatchItem | null>(null);
  const [managingGroups, setManagingGroups] = useState(false);
  const [transferDialog, setTransferDialog] = useState<TransferDialog>(null);
  const [editingCash, setEditingCash] = useState(false);
  const [transferHighlight, setTransferHighlight] = useState<string | null>(null);
  // 只有在股票或關注分頁才抓報價（盤中每 30 秒）；總覽的淨資產用上次寫回 Firestore 的股價
  const live = useStockQuotes(stockSymbols, tab === 'stocks' || tab === 'watch');
  // 關注卡片的當日小走勢；要等報價回來才知道是上市還是上櫃，所以從報價拿市場別
  const sparkItems = useMemo(() => {
    const symbols = new Set(watchSections.flatMap((section) => section.items.map((item) => item.symbol)));
    return [...symbols].flatMap((symbol): [string, StockMarket][] => {
      const quote = live.quotes.get(symbol);
      return quote ? [[symbol, quote.market]] : [];
    });
  }, [watchSections, live.quotes]);
  const sparks = useStockSparks(sparkItems, tab === 'watch', live.marketOpen);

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
    // 淨資產也用即時股價算，跟股票分頁的總市值對得起來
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

  // ========== 報價寫回備用股價 ==========
  // 寫回後總覽頁的淨資產也會是最新價格，Worker 之後連不上時市值也不會停在很久以前
  const syncedRef = useRef(new Set<string>());
  const { syncPrice } = stocks;
  useEffect(() => {
    if (!canEdit) return;
    for (const holding of stocks.holdings) {
      const quote = live.quotes.get(holding.symbol);
      if (!quote || !needsPriceSync(holding, quote)) continue;
      // 同一個價格只送一次，避免 Firestore 回寫觸發重新渲染時又送一次
      const syncKey = `${holding.id}:${quote.date}:${quote.price}`;
      if (syncedRef.current.has(syncKey)) continue;
      syncedRef.current.add(syncKey);
      syncPrice(holding.id, quote.price, quote.date).catch(() => syncedRef.current.delete(syncKey));
    }
  }, [canEdit, stocks.holdings, live.quotes, syncPrice]);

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
    payFrom: string | null,
  ): Promise<void> => {
    await stocks.saveHolding(input, existing);
    if (payFrom !== null && payFrom !== settings.stockPayAccountId) {
      // 記住這次選的扣款帳戶，下次新增持股就預選它；存失敗不影響持股本身
      saveSettings({ stockPayAccountId: payFrom }).catch(() => undefined);
    }
    if (payFrom !== null && payFrom !== NO_PAY_ACCOUNT_ID) {
      await saveTransfer({
        fromAccountId: payFrom,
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

  // ========== 事件處理：關注清單 ==========
  const groupName = (groupId: string): string => (
    settings.stockWatchGroups.find((group) => group.id === groupId)?.name ?? '未分組'
  );

  const handleQuickWatch = async (entry: StockListEntry, groupId: string): Promise<void> => {
    try {
      await watch.saveWatch({ symbol: entry[0], name: entry[1], groupId, targetPrice: 0, note: '' });
      toast.success(`已把 ${entry[1]} 加入「${groupName(groupId)}」`);
    } catch {
      toast.error('加入關注失敗，請稍後再試');
    }
  };

  // existing 是 null 代表持股第一次設目標價，會新建一筆關注
  const handleSaveWatch = async (input: StockWatchInput, existing: StockWatch | null): Promise<void> => {
    await watch.saveWatch(input, existing ?? undefined);
    toast.success(existing ? '關注已更新' : '目標價已設定');
  };

  const handleDeleteWatch = async (item: StockWatch): Promise<boolean> => {
    const confirmed = await confirm({
      title: '移除關注',
      message: `確定不再關注「${item.symbol} ${item.name}」嗎？`,
      confirmText: '移除',
      danger: true,
    });
    if (!confirmed) return false;
    await watch.deleteWatch(item.id);
    toast.success('已移除關注');
    return true;
  };

  // 群組存在記帳設定裡；被刪掉的群組，裡面的股票搬到未分組，不會跟著消失
  const handleSaveGroups = async (groups: StockWatchGroup[], removedIds: string[]): Promise<void> => {
    const orphanIds = watch.watchlist.filter((item) => removedIds.includes(item.groupId)).map((item) => item.id);
    await saveSettings({ stockWatchGroups: groups });
    if (orphanIds.length > 0) await watch.moveToGroup(orphanIds, UNGROUPED_ID);
    toast.success('群組已更新');
  };

  // 扣款帳戶下拉的選項：第二行顯示目前餘額，選之前就知道錢夠不夠
  const payOptions: PayOption[] = [
    { id: CASH_ACCOUNT_ID, label: CASH_ACCOUNT_LABEL, meta: `餘額 ${formatMoney(cash)}`, kind: 'cash' },
    ...payableAccounts.map((account) => ({
      id: account.id,
      label: account.name,
      meta: `餘額 ${formatMoney(balances.get(account.id) ?? 0)}`,
      kind: account.type === 'bank' ? 'bank' as const : 'wallet' as const,
    })),
  ];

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
      <DataReadError message={watch.loadError} />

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
        ) : tab === 'stocks' ? (
          <m.div key="stocks" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
            <StockPortfolio
              holdings={stocks.holdings}
              live={live}
              canEdit={canEdit}
              onAdd={() => setStockDialog('new')}
              onEdit={setStockDialog}
            />
          </m.div>
        ) : (
          <m.div key="watch" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
            <StockWatchPanel
              sections={watchSections}
              live={live}
              canEdit={canEdit}
              onQuickAdd={handleQuickWatch}
              sparks={sparks}
              onOpen={setDetailItem}
              onManageGroups={() => setManagingGroups(true)}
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
          payOptions={payOptions}
          defaultPayFrom={settings.stockPayAccountId}
          canEdit={canEdit}
          onSave={handleSaveHolding}
          onDelete={handleDeleteHolding}
          onClose={() => setStockDialog(null)}
        />
      )}

      {detailItem && (
        <StockDetailSheet
          item={detailItem}
          quote={live.quotes.get(detailItem.symbol)}
          marketOpen={live.marketOpen}
          holdings={stocks.holdings.filter((holding) => holding.symbol === detailItem.symbol)}
          canEdit={canEdit}
          onEdit={() => {
            // 詳情和編輯表單不疊兩層彈窗，直接換成編輯表單
            setDetailItem(null);
            setWatchDialog(detailItem);
          }}
          onClose={() => setDetailItem(null)}
        />
      )}

      {watchDialog && (
        <StockWatchEditor
          item={watchDialog}
          groups={settings.stockWatchGroups}
          quote={live.quotes.get(watchDialog.symbol)}
          canEdit={canEdit}
          onSave={handleSaveWatch}
          onDelete={handleDeleteWatch}
          onClose={() => setWatchDialog(null)}
        />
      )}

      {managingGroups && (
        <StockWatchGroupManager
          groups={settings.stockWatchGroups}
          counts={new Map(watchSections.map((section) => [section.id, section.items.length]))}
          canEdit={canEdit}
          onSave={handleSaveGroups}
          onClose={() => setManagingGroups(false)}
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
