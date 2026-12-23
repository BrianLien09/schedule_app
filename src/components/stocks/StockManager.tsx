'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useExpenseData } from '@/hooks/useExpenseData';
import { useStockHoldings } from '@/hooks/useStockHoldings';
import { useStockQuotes } from '@/hooks/useStockQuotes';
import { useStockWatchlist } from '@/hooks/useStockWatchlist';
import { useStockSparks } from '@/hooks/useStockCharts';
import { useAccountBalances } from '@/hooks/useAccountBalances';
import { useHoldingPriceSync } from '@/hooks/useHoldingPriceSync';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';
import {
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  NO_PAY_ACCOUNT_ID,
  STOCK_ACCOUNT_ID,
  UNGROUPED_ID,
  type StockHolding,
  type StockHoldingInput,
  type StockWatch,
  type StockWatchGroup,
  type StockWatchInput,
} from '@/data/expenses';
import { LoadingSpinner } from '@/components/shared/Loading';
import DataReadError from '@/components/shared/DataReadError';
import { EditorSegmented } from '@/components/shared/EditorForm';
import StockPortfolio from '@/components/expense/StockPortfolio';
import StockWatchPanel from '@/components/expense/StockWatchPanel';
import StockWatchEditor from '@/components/expense/StockWatchEditor';
import StockDetailSheet from '@/components/expense/StockDetailSheet';
import StockWatchGroupManager from '@/components/expense/StockWatchGroupManager';
import ExpenseStockEditor, { type PayOption } from '@/components/expense/ExpenseStockEditor';
import { formatMoney } from '@/utils/expenses';
import { buildWatchSections, type StockMarket, type WatchItem } from '@/utils/stocks';
import { localDateKey } from '@/utils/agenda';
import { tabContent } from '@/lib/motion';
import styles from '@/components/expense/Expense.module.css';

type StockTab = 'holdings' | 'watch';

const TAB_OPTIONS: { value: StockTab; label: string }[] = [
  { value: 'watch', label: '關注' },
  { value: 'holdings', label: '庫存' },
];

/** 持股編輯彈窗：null 關閉、'new' 新增、持股物件代表編輯 */
type StockDialog = null | 'new' | StockHolding;

/**
 * 股票頁
 *
 * 從資產頁拆出來：盤中想看的是行情，不是帳戶餘額，兩件事分開才不用每次切分頁。
 * 「關注」可以搜尋股票加入追蹤，「庫存」看自己持股的損益。
 */
export default function StockManager() {
  // ========== 資料與共用服務 ==========
  const { records, accounts, transfers, settings, loading, loadError, canEdit, saveTransfer, saveSettings } = useExpenseData();
  const stocks = useStockHoldings();
  const watch = useStockWatchlist();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { payableAccounts, cash, balances } = useAccountBalances(accounts, records, transfers, settings.cashOpeningBalance);

  // ========== 畫面狀態 ==========
  const [tab, setTab] = useState<StockTab>('watch');
  const [detail, setDetail] = useState<WatchItem | null>(null);
  const [stockDialog, setStockDialog] = useState<StockDialog>(null);
  const [watchDialog, setWatchDialog] = useState<WatchItem | null>(null);
  const [managingGroups, setManagingGroups] = useState(false);

  // ========== 報價與走勢 ==========
  // 持股、關注的一起查，一次請求就拿齊整頁要的報價
  const symbols = useMemo(
    () => [...new Set([...stocks.holdings, ...watch.watchlist].map((item) => item.symbol))],
    [stocks.holdings, watch.watchlist],
  );
  const live = useStockQuotes(symbols, true);
  useHoldingPriceSync(stocks.holdings, live.quotes, canEdit, stocks.syncPrice);

  // 關注頁的分段：庫存（持股自動帶入）→ 自訂群組 → 未分組
  const watchSections = useMemo(
    () => buildWatchSections(stocks.holdings, watch.watchlist, settings.stockWatchGroups),
    [stocks.holdings, watch.watchlist, settings.stockWatchGroups],
  );
  const watchItems = useMemo(() => watchSections.flatMap((section) => section.items), [watchSections]);

  // 小走勢要知道上市還是上櫃，所以等報價回來才抓
  const sparkItems = useMemo(
    () => [...new Set(watchItems.map((item) => item.symbol))].flatMap((symbol): [string, StockMarket][] => {
      const quote = live.quotes.get(symbol);
      return quote ? [[symbol, quote.market]] : [];
    }),
    [watchItems, live.quotes],
  );
  const sparks = useStockSparks(sparkItems, tab === 'watch', live.marketOpen);

  // 詳情開著時加入關注，清單會更新；重新對一次才拿得到最新的關注資料
  const detailItem = detail && (
    watchItems.find((item) => item.key === detail.key)
    ?? watchItems.find((item) => item.symbol === detail.symbol)
    ?? detail
  );

  // ========== 事件處理：打開詳情 ==========
  // 持股一定會出現在關注的「庫存」分段，直接拿那一筆，目標價等資料才會一起帶到
  const openHolding = (holding: StockHolding): void => {
    setDetail(watchItems.find((item) => item.symbol === holding.symbol) ?? null);
  };

  // ========== 事件處理：持股 ==========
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

  // ========== 事件處理：關注清單 ==========
  const groupName = (groupId: string): string => (
    settings.stockWatchGroups.find((group) => group.id === groupId)?.name ?? '未分組'
  );

  const follow = async ({ symbol, name }: Pick<WatchItem, 'symbol' | 'name'>, groupId: string): Promise<void> => {
    try {
      await watch.saveWatch({ symbol, name, groupId, targetPrice: 0, note: '' });
      toast.success(`已把 ${name} 加入「${groupName(groupId)}」`);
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

  // ========== 載入中 ==========
  if (loading || stocks.loading) {
    return (
      <div key="loading" className={styles.container}>
        <LoadingSpinner text="正在讀取股票..." />
      </div>
    );
  }

  // ========== 主要畫面 ==========
  return (
    <div key="content" className={`${styles.container} ${styles.containerWide}`}>
      <DataReadError message={loadError} />
      <DataReadError message={stocks.loadError} />
      <DataReadError message={watch.loadError} />

      <header className={`${styles.pageHeader} page-section-enter`}>
        <h1 className={`hide-on-mobile ${styles.pageTitle}`}>股票</h1>
        <EditorSegmented value={tab} options={TAB_OPTIONS} ariaLabel="切換關注與庫存" size="compact" animated onChange={setTab} />
      </header>

      <div className={styles.stack}>
        <AnimatePresence mode="wait" initial={false}>
          {tab === 'holdings' ? (
            <m.div key="holdings" variants={tabContent} initial="hidden" animate="show" exit="exit">
              <StockPortfolio
                holdings={stocks.holdings}
                live={live}
                canEdit={canEdit}
                onAdd={() => setStockDialog('new')}
                onOpen={openHolding}
              />
            </m.div>
          ) : (
            <m.div key="watch" variants={tabContent} initial="hidden" animate="show" exit="exit">
              <StockWatchPanel
                sections={watchSections}
                live={live}
                canEdit={canEdit}
                sparks={sparks}
                onQuickAdd={([symbol, name], groupId) => follow({ symbol, name }, groupId)}
                onOpen={setDetail}
                onManageGroups={() => setManagingGroups(true)}
              />
            </m.div>
          )}
        </AnimatePresence>
      </div>

      {/* 詳情和編輯表單不疊兩層彈窗，按編輯時直接換成表單 */}
      {detailItem && (
        <StockDetailSheet
          item={detailItem}
          quote={live.quotes.get(detailItem.symbol)}
          marketOpen={live.marketOpen}
          holdings={stocks.holdings.filter((holding) => holding.symbol === detailItem.symbol)}
          canEdit={canEdit}
          onFollow={() => follow(detailItem, UNGROUPED_ID)}
          onEdit={() => {
            setDetail(null);
            setWatchDialog(detailItem);
          }}
          onEditHolding={(holding) => {
            setDetail(null);
            setStockDialog(holding);
          }}
          onClose={() => setDetail(null)}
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
    </div>
  );
}
