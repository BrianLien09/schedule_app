'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { HOLDINGS_GROUP_ID, UNGROUPED_ID } from '@/data/expenses';
import type { UseStockQuotesResult } from '@/hooks/useStockQuotes';
import { EmptyState } from '@/components/shared/Loading';
import { PencilIcon, TrendingUpIcon } from '@/components/shared/Icons';
import StockSearchInput from '@/components/expense/StockSearchInput';
import { Sparkline } from '@/components/expense/StockCharts';
import { QuoteBar, trendClass } from '@/components/expense/StockPortfolio';
import { formatSignedPercent } from '@/utils/expenses';
import {
  dayRangePosition,
  formatPrice,
  formatVolume,
  INTRADAY_SLOTS,
  quoteTimeLabel,
  signedChange,
  targetGap,
  type SparkLine,
  type StockListEntry,
  type StockQuote,
  type WatchItem,
  type WatchSection,
} from '@/utils/stocks';
import { listItem, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import panelStyles from './Expense.module.css';
import detailStyles from './StockDetail.module.css';
import styles from './StockPortfolio.module.css';

// ========== 單檔關注卡片 ==========

interface WatchCardProps {
  item: WatchItem;
  quote: StockQuote | undefined;
  spark: SparkLine | undefined;
  marketOpen: boolean;
  canEdit: boolean;
  onOpen: () => void;
}

/**
 * 小走勢圖的資料：Yahoo 5 分鐘線最後一根可能落後幾分鐘，
 * 把報價的最新成交價補在最後，線的終點才會跟卡片上的現價一致
 */
function sparkCloses(spark: SparkLine | undefined, quote: StockQuote | undefined): number[] {
  if (!spark || spark.closes.length === 0) return [];
  const last = spark.closes[spark.closes.length - 1];
  if (!quote || quote.price === last || spark.closes.length >= INTRADAY_SLOTS) return spark.closes;
  return [...spark.closes, quote.price];
}

/**
 * 一檔關注股一張卡：現價與漲跌、當日小走勢、開盤與成交量、今日最低到最高的區間、距離目標價還差多少
 *
 * 目標價當成「想買進的價位」：現價跌到目標價以下就標「已到價」。點卡片打開個股詳情。
 */
function WatchCard({ item, quote, spark, marketOpen, canEdit, onOpen }: WatchCardProps) {
  const targetPrice = item.watch?.targetPrice ?? 0;
  const note = item.watch?.note ?? '';
  const position = quote ? dayRangePosition(quote) : null;
  const gap = quote ? targetGap(quote.price, targetPrice) : null;
  const hit = gap !== null && gap <= 0;
  // 昨收在今日區間的位置；超出區間（跳空）就不畫參考線
  const prevAt = quote && quote.high !== null && quote.low !== null && quote.high > quote.low
    ? (quote.prevClose - quote.low) / (quote.high - quote.low)
    : null;
  const closes = sparkCloses(spark, quote);

  return (
    <m.button
      type="button"
      className={styles.card}
      aria-label={`查看 ${item.symbol} ${item.name} 詳細行情`}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.985 }}
      transition={SPRING_SNAPPY}
      onClick={onOpen}
    >
      {/* ========== 名稱與現價 ========== */}
      <span className={styles.cardHead}>
        <span className={styles.cardName}>
          <strong>{item.name}</strong>
          <span className={styles.watchMeta}>
            {item.symbol}
            {item.owned && <span className={styles.badge}>已持有</span>}
            {hit && <span className={`${styles.badge} ${styles.badgeHit}`}>已到目標價</span>}
          </span>
        </span>
        <span className={styles.cardPrice}>
          {quote ? (
            <>
              <m.strong
                key={quote.price}
                initial={{ opacity: 0.3, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SPRING_SOFT}
              >
                {formatPrice(quote.price)}
              </m.strong>
              <span className={trendClass(quote.change)}>
                {signedChange(quote.change)}（{formatSignedPercent(quote.changeRatio)}）
              </span>
            </>
          ) : (
            <>
              <strong>—</strong>
              <span>等待報價</span>
            </>
          )}
        </span>
      </span>

      {/* ========== 當日小走勢與開盤、成交量 ========== */}
      {quote && (closes.length > 0 || quote.open !== null) && (
        <span className={detailStyles.cardSpark}>
          {/* 盤中橫軸固定成整天長度，看得出走到哪；收盤後 Yahoo 偶爾少幾根，直接撐滿寬度 */}
          {closes.length > 0 && (
            <Sparkline closes={closes} prevClose={quote.prevClose} slots={marketOpen ? INTRADAY_SLOTS : closes.length} />
          )}
          <span className={detailStyles.miniStats}>
            <span>開 <strong>{quote.open !== null ? formatPrice(quote.open) : '—'}</strong></span>
            <span>量 <strong>{quote.volume !== null ? formatVolume(quote.volume) : '—'}</strong></span>
          </span>
        </span>
      )}

      {/* ========== 今日區間 ========== */}
      {quote && position !== null && quote.low !== null && quote.high !== null && (
        <span className={styles.range}>
          <span className={styles.label}>今日區間・{quoteTimeLabel(quote, marketOpen)}</span>
          <span className={styles.rangeTrack} aria-hidden="true">
            <span className={styles.rangeLine} />
            {prevAt !== null && prevAt >= 0 && prevAt <= 1 && (
              <span className={styles.rangePrev} style={{ left: `${prevAt * 100}%` }} title="昨收" />
            )}
            <m.span
              className={`${styles.trackDot} ${quote.change >= 0 ? styles.trackDotUp : styles.trackDotDown}`}
              initial={false}
              animate={{ left: `${position * 100}%` }}
              transition={SPRING_SOFT}
            />
          </span>
          <span className={styles.rangeLabels}>
            <span>最低 {formatPrice(quote.low)}</span>
            <span>昨收 {formatPrice(quote.prevClose)}</span>
            <span>最高 {formatPrice(quote.high)}</span>
          </span>
        </span>
      )}

      {/* ========== 目標價 ========== */}
      {targetPrice > 0 ? (
        <span className={styles.target}>
          <span className={styles.label}>買進目標價 {formatPrice(targetPrice)}</span>
          {gap === null ? (
            <strong>等待報價</strong>
          ) : hit ? (
            <strong className={styles.up}>已低於目標 {formatSignedPercent(gap)}</strong>
          ) : (
            <strong>還要再跌 {formatSignedPercent(-gap).replace('-', '')} 才到價</strong>
          )}
        </span>
      ) : (
        <span className={styles.label}>
          {canEdit ? '點卡片看詳細走勢，也能設定想買進的目標價' : '點卡片看詳細走勢'}
        </span>
      )}

      {note && <span className={styles.label}>{note}</span>}
    </m.button>
  );
}

// ========== 關注分頁 ==========

/** 篩選列的「全部」；其他值直接用群組 id（庫存、未分組是保留值） */
const ALL = 'all';

interface StockWatchPanelProps {
  /** buildWatchSections 整理好的分段：庫存 → 自訂群組 → 未分組 */
  sections: WatchSection[];
  live: UseStockQuotesResult;
  /** 各檔當日小走勢，key 是代號 */
  sparks: Map<string, SparkLine>;
  canEdit: boolean;
  /** 從搜尋框直接加入到某個群組 */
  onQuickAdd: (entry: StockListEntry, groupId: string) => Promise<void>;
  /** 點卡片打開個股詳情 */
  onOpen: (item: WatchItem) => void;
  onManageGroups: () => void;
}

export default function StockWatchPanel({ sections, live, sparks, canEdit, onQuickAdd, onOpen, onManageGroups }: StockWatchPanelProps) {
  // ========== 篩選與搜尋狀態 ==========
  const [filter, setFilter] = useState<string>(ALL);
  const [keyword, setKeyword] = useState('');
  const [adding, setAdding] = useState(false);
  // 選中的群組被刪掉時退回「全部」，不會停在一個不存在的分頁
  const activeFilter = filter === ALL || sections.some((section) => section.id === filter) ? filter : ALL;
  const visible = activeFilter === ALL ? sections : sections.filter((section) => section.id === activeFilter);
  const total = useMemo(
    () => new Set(sections.flatMap((section) => section.items.map((item) => item.symbol))).size,
    [sections],
  );

  // ========== 搜尋加入 ==========
  // 停在自訂群組時加進那一組；在全部、庫存、未分組時加到未分組
  const targetSection = sections.find((section) => section.id === activeFilter);
  const targetGroupId = targetSection && targetSection.id !== HOLDINGS_GROUP_ID ? targetSection.id : UNGROUPED_ID;
  const targetName = targetGroupId === UNGROUPED_ID ? '未分組' : targetSection?.name ?? '未分組';
  // 同一組裡已經有的不再出現在建議裡；不同組可以重複放（例如 0056 同時在 ETF 跟高股息）
  const excluded = useMemo(() => {
    const section = sections.find((item) => item.id === targetGroupId);
    return new Set(section?.items.map((item) => item.symbol) ?? []);
  }, [sections, targetGroupId]);

  const add = async (entry: StockListEntry): Promise<void> => {
    if (adding) return;
    setAdding(true);
    try {
      await onQuickAdd(entry, targetGroupId);
      setKeyword('');
    } finally {
      setAdding(false);
    }
  };

  const tabs = [
    { id: ALL, name: '全部', count: total },
    ...sections.map((section) => ({ id: section.id, name: section.name, count: section.items.length })),
  ];

  // ========== 畫面 ==========
  return (
    <section className={`${panelStyles.panel} page-section-enter`} aria-label="關注清單">
      <div className={panelStyles.panelHeader}>
        <h2 className={panelStyles.panelTitle}>關注清單</h2>
      </div>

      {/* ========== 群組篩選列 ========== */}
      <div className={styles.groupBar}>
        <div className={styles.groupTabs} role="tablist" aria-label="關注群組">
          {tabs.map((tab) => {
            const active = tab.id === activeFilter;
            return (
              <button
                key={tab.id || 'ungrouped'}
                type="button"
                role="tab"
                aria-selected={active}
                className={`${styles.groupTab} ${active ? styles.groupTabActive : ''}`}
                onClick={() => setFilter(tab.id)}
              >
                {active && <m.span layoutId="watch-group-tab" className={styles.groupTabFill} transition={SPRING_SNAPPY} />}
                <span className={styles.groupTabText}>
                  {tab.name}
                  <span className={styles.groupTabCount}>{tab.count}</span>
                </span>
              </button>
            );
          })}
        </div>
        {canEdit && (
          <button type="button" className={styles.groupManage} onClick={onManageGroups}>
            <PencilIcon size={14} />群組
          </button>
        )}
      </div>

      {canEdit && activeFilter !== HOLDINGS_GROUP_ID && (
        <div className={styles.watchAdd}>
          <StockSearchInput
            id="watch-search"
            value={keyword}
            placeholder={`搜尋代號或名稱，加入「${targetName}」`}
            disabled={adding}
            excludeSymbols={excluded}
            enterPicksFirst
            onChange={setKeyword}
            onPick={(entry) => { void add(entry); }}
          />
        </div>
      )}

      <QuoteBar live={live} />

      {/* 沒有持股、沒有群組、也沒有關注時才顯示空狀態；有空群組時要讓人看到群組 */}
      {sections.length === 0 ? (
        <EmptyState
          compact
          icon={<TrendingUpIcon size={36} />}
          title="還沒有關注的股票"
          message="在上面搜尋想追蹤的股票，選了就會加入；持股會自動出現在「庫存」"
        />
      ) : (
        <>
          {/* 切換群組時整塊淡出淡入，用 key 讓 AnimatePresence 認得是不同內容 */}
          <AnimatePresence mode="wait" initial={false}>
            <m.div
              key={activeFilter || 'ungrouped'}
              className={styles.section}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {visible.map((section) => (
                <div key={section.id || 'ungrouped'} className={styles.section}>
                  {activeFilter === ALL && (
                    <div className={styles.sectionHead}>
                      <h3 className={styles.sectionTitle}>{section.name}</h3>
                      <span className={styles.label}>{section.items.length} 檔</span>
                    </div>
                  )}
                  {section.items.length === 0 ? (
                    <p className={styles.sectionEmpty}>
                      {canEdit ? `這組還沒有股票，切到「${section.name}」後用上面的搜尋加入` : '這組還沒有股票'}
                    </p>
                  ) : (
                    <div className={styles.watchList}>
                      <AnimatePresence initial={false}>
                        {section.items.map((item) => (
                          <m.div
                            key={item.key}
                            layout
                            variants={listItem}
                            initial="hidden"
                            animate="show"
                            exit="exit"
                            transition={SPRING_SOFT}
                          >
                            <WatchCard
                              item={item}
                              quote={live.quotes.get(item.symbol)}
                              spark={sparks.get(item.symbol)}
                              marketOpen={live.marketOpen}
                              canEdit={canEdit}
                              onOpen={() => onOpen(item)}
                            />
                          </m.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  )}
                </div>
              ))}
            </m.div>
          </AnimatePresence>
        </>
      )}

      <p className={panelStyles.panelHint}>
        持股會自動出現在「庫存」。點卡片可以看 1 日到 1 年的走勢、52 週高低與本益比。小走勢圖和今日區間的虛線、直線都是昨收位置；目標價當作想買進的價位，跌到以下會標「已到目標價」。
      </p>
    </section>
  );
}
