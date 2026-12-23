'use client';

import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { VersionEventKind, VersionEventList } from '@/data/versionEvents';
import type { RemoteState } from '@/hooks/useRemoteList';
import { ChevronDownIcon, ExternalLinkIcon, RefreshIcon } from '@/components/shared/Icons';
import { EASE_OUT, SPRING_SOFT, tabContent } from '@/lib/motion';
import { buildRows, monthDay, nowPosition, versionStatus, weekTicks } from '@/utils/versionTimeline';
import styles from './VersionTimeline.module.css';

const KINDS: { value: VersionEventKind; label: string }[] = [
  { value: 'banner', label: '徵集' },
  { value: 'event', label: '活動' },
  { value: 'gift', label: '福利' },
];

/** 活動常有十幾個，先顯示最急的幾個，其他展開再看 */
const COLLAPSED_ROWS = 6;

interface VersionTimelineProps {
  remote: RemoteState<VersionEventList>;
  now: number;
  onRetry: () => void;
}

/** 版本活動時間軸：整條軸是一個版本，每列是一個檔期，直線是今天 */
export default function VersionTimeline({ remote, now, onRetry }: VersionTimelineProps) {
  const [kind, setKind] = useState<VersionEventKind>('banner');
  const [expanded, setExpanded] = useState(false);
  const { list } = remote;

  // ========== 還沒有資料 ==========

  if (!list) {
    return (
      <section className={styles.placeholder} aria-live="polite">
        <p>{remote.status === 'loading' ? '正在讀取官網的版本活動…' : '目前讀不到官網的版本活動'}</p>
        {remote.status === 'error' && (
          <button type="button" className={styles.more} onClick={onRetry}>
            <RefreshIcon size={18} /> 重新讀取
          </button>
        )}
      </section>
    );
  }

  // ========== 畫面 ==========

  const rows = buildRows(list, kind, now);
  const visible = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
  const today = nowPosition(list, now);

  return (
    <section className={styles.section} aria-labelledby="version-heading">
      <header className={styles.header}>
        <div>
          <h2 id="version-heading" className={styles.heading}>{list.version}</h2>
          <p className={styles.source}>
            {monthDay(list.startsOn)} 到 {monthDay(list.endsAt)}，{versionStatus(list, now)}
            <a href={list.sourceUrl} target="_blank" rel="noopener noreferrer">官網公告 <ExternalLinkIcon size={14} /></a>
          </p>
        </div>
        <div className={styles.kinds} role="group" aria-label="檔期類型">
          {KINDS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={kind === item.value}
              className={`${styles.kind} ${kind === item.value ? styles.kindActive : ''}`}
              onClick={() => {
                setKind(item.value);
                setExpanded(false);
              }}
            >
              {kind === item.value && <m.span layoutId="version-kind" className={styles.kindPill} transition={SPRING_SOFT} />}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </header>

      {remote.status === 'error' && (
        <p className={styles.warning} role="status">目前連不上官網，先顯示 {new Date(list.fetchedAt).toLocaleString('zh-TW')} 的內容。</p>
      )}

      <div className={styles.panel}>
        {/* 刻度與今天的直線鋪在所有列後面，才能一眼對到每個檔期 */}
        <div className={styles.grid} aria-hidden="true">
          {weekTicks(list).map((tick) => (
            <span key={tick.key} className={styles.tick} style={{ left: `${tick.left}%` }}>{monthDay(tick.key)}</span>
          ))}
          {today !== null && (
            <m.span
              className={styles.today}
              style={{ left: `${today}%` }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            />
          )}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <m.ul key={kind} className={styles.rows} variants={tabContent} initial="hidden" animate="show" exit="exit">
            {visible.map((row, index) => (
              <li key={`${row.name}-${row.startsOn}`} className={`${styles.row} ${styles[row.phase]}`}>
                <span className={styles.label}>
                  <strong>{row.name}</strong>
                  {row.featured && <span>{row.featured}</span>}
                  <span className={styles.status}>{row.status}</span>
                </span>
                <span className={styles.track} title={`${monthDay(row.startsOn)} 到 ${monthDay(row.endsAt)} ${row.endsAt.slice(11)}`}>
                  <m.span
                    className={styles.bar}
                    style={{ left: `${row.left}%`, width: `${row.width}%` }}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.55, delay: Math.min(index, 8) * 0.05, ease: [0.22, 1, 0.36, 1] }}
                  />
                </span>
              </li>
            ))}
          </m.ul>
        </AnimatePresence>
      </div>

      {rows.length > COLLAPSED_ROWS && (
        <button type="button" className={styles.more} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          <m.span className={styles.chevron} animate={{ rotate: expanded ? 180 : 0 }} transition={EASE_OUT}><ChevronDownIcon size={18} /></m.span>
          {expanded ? '收合' : `再看 ${rows.length - COLLAPSED_ROWS} 個`}
        </button>
      )}
    </section>
  );
}
