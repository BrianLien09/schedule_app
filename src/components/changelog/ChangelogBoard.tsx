'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import Button from '@/components/shared/Button';
import { EditorSegmented } from '@/components/shared/EditorForm';
import { CloseIcon, MessageIcon } from '@/components/shared/Icons';
import { FEEDBACK_LINK } from '@/config/navigation';
import { EASE_OUT, SPRING_SNAPPY } from '@/lib/motion';
import { ITEM_TYPES, RELEASES, filterReleases, monthlyActivity, type ItemType } from '@/utils/changelog';
import ActivityChart from './ActivityChart';
import ReleaseTimeline from './ReleaseTimeline';
import { ITEM_TYPE_META } from './itemTypes';
import styles from './Changelog.module.css';

type TypeFilter = ItemType | 'all';

/** 版本有上百個，一次全畫手機會卡，先顯示這麼多再按鈕載入 */
const PAGE_SIZE = 10;

const TYPE_OPTIONS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: '全部' },
  ...ITEM_TYPES.map((type) => ({ value: type, label: ITEM_TYPE_META[type].shortLabel })),
];

/** 開發日誌：內容由 npm run changelog 依 commit 歷史產生，這裡只負責顯示與篩選 */
export default function ChangelogBoard() {
  // ========== 狀態 ==========
  const [type, setType] = useState<TypeFilter>('all');
  const [month, setMonth] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // ========== 篩選 ==========
  const activity = useMemo(() => monthlyActivity(RELEASES), []);
  const releases = useMemo(() => filterReleases(RELEASES, type, month), [type, month]);
  const latest = RELEASES[0];
  const hiddenCount = Math.max(0, releases.length - visibleCount);

  // 換條件就從頭開始看，不沿用上一次展開的數量
  const changeType = (next: TypeFilter): void => {
    setType(next);
    setVisibleCount(PAGE_SIZE);
  };
  const changeMonth = (next: string | null): void => {
    setMonth(next);
    setVisibleCount(PAGE_SIZE);
  };

  // ========== 畫面 ==========
  return (
    <div className={styles.board}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>開發日誌</h1>
          {latest && (
            <p className={styles.subtitle}>目前版本 <strong>v{latest.version}</strong>・共 {RELEASES.length} 次更新</p>
          )}
        </div>
        <m.div whileTap={{ scale: 0.97 }} transition={SPRING_SNAPPY}>
          <Link href={FEEDBACK_LINK.href} className={styles.feedbackLink}>
            <MessageIcon size={18} />
            問題回報與功能建議
          </Link>
        </m.div>
      </header>

      <div className={styles.filters}>
        <EditorSegmented value={type} options={TYPE_OPTIONS} onChange={changeType} ariaLabel="更新類型" size="compact" animated />
        <AnimatePresence>
          {month && (
            <m.button
              key="month-chip"
              type="button"
              className={styles.monthChip}
              aria-label="取消月份篩選"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={EASE_OUT}
              onClick={() => changeMonth(null)}
            >
              {Number(month.slice(5))}月
              <CloseIcon size={14} />
            </m.button>
          )}
        </AnimatePresence>
      </div>

      <ActivityChart activity={activity} type={type} selectedMonth={month} onSelectMonth={changeMonth} />

      {releases.length === 0 ? (
        <p key="empty" className={styles.empty}>沒有符合條件的更新</p>
      ) : (
        // key 跟著條件換，切換篩選時整份清單重新進場
        <ReleaseTimeline
          key={`${type}-${month}`}
          releases={releases.slice(0, visibleCount)}
          latestVersion={latest?.version}
        />
      )}

      {hiddenCount > 0 && (
        <Button variant="secondary" className={styles.more} onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
          顯示更早的版本（還有 {hiddenCount} 個）
        </Button>
      )}
    </div>
  );
}
