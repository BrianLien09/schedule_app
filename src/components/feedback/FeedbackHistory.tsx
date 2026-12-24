'use client';

import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import Button from '@/components/shared/Button';
import DataReadError from '@/components/shared/DataReadError';
import { LoadingSpinner } from '@/components/shared/Loading';
import {
  FEEDBACK_STATUSES,
  KIND_LABEL,
  STATUS_LABEL,
  getFeedbackSummary,
  type Feedback,
} from '@/data/feedback';
import { useFeedback } from '@/hooks/useFeedback';
import { EASE_OUT, SPRING_SOFT } from '@/lib/motion';
import styles from './Feedback.module.css';

const PAGE_SIZE = 5;

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('zh-TW');
}

/** 各狀態的比例條：一眼看出還有多少沒處理 */
function StatusOverview({ items }: { items: Feedback[] }) {
  const counts = FEEDBACK_STATUSES
    .map((status) => ({ status, count: items.filter((item) => item.status === status).length }))
    .filter(({ count }) => count > 0);

  return (
    <div className={styles.overview}>
      <div className={styles.bar} aria-hidden="true">
        {counts.map(({ status, count }) => (
          <m.span
            key={status}
            data-status={status}
            className={styles.barSegment}
            initial={{ flexGrow: 0 }}
            animate={{ flexGrow: count }}
            transition={SPRING_SOFT}
          />
        ))}
      </div>
      <ul className={styles.legend}>
        {counts.map(({ status, count }) => (
          <li key={status}>
            <span className={styles.swatch} data-status={status} aria-hidden="true" />
            {STATUS_LABEL[status]}
            <strong>{count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FeedbackItem({ item }: { item: Feedback }) {
  const meta = [item.page, item.reporter, formatDate(item.createdAt)].filter(Boolean).join('・');
  return (
    <>
      <div className={styles.itemHeader}>
        <span className={styles.itemKind}>{KIND_LABEL[item.kind]}</span>
        <span className={styles.status} data-status={item.status}>{STATUS_LABEL[item.status]}</span>
      </div>
      <p className={styles.itemTitle}>{getFeedbackSummary(item)}</p>
      <p className={styles.itemMeta}>{meta}</p>
      {item.resolution && <p className={styles.resolution}><strong>處理說明</strong>{item.resolution}</p>}
    </>
  );
}

/** 最近的回報與處理進度 */
export default function FeedbackHistory() {
  const { items, loading, loadError } = useFeedback();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const hiddenCount = Math.max(0, items.length - visibleCount);

  return (
    <section className={styles.history} aria-label="最近的回報">
      <h2 className={styles.historyTitle}>最近的回報</h2>
      <DataReadError message={loadError} />
      {loading && <LoadingSpinner key="loading" text="載入回報中..." />}
      {!loading && !loadError && items.length === 0 && (
        <p key="empty" className={styles.empty}>還沒有人回報，你可以當第一個。</p>
      )}

      {items.length > 0 && (
        <>
          <StatusOverview items={items} />
          <ul className={styles.items}>
            <AnimatePresence initial={false}>
              {items.slice(0, visibleCount).map((item) => (
                <m.li
                  key={item.id}
                  layout="position"
                  className={styles.item}
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={EASE_OUT}
                >
                  <FeedbackItem item={item} />
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}

      {hiddenCount > 0 && (
        <Button variant="secondary" className={styles.more} onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
          顯示更早的回報（還有 {hiddenCount} 筆）
        </Button>
      )}
    </section>
  );
}
