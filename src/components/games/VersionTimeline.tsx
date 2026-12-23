'use client';

import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { GameGuide } from '@/data/gameGuides';
import type { GameProfile } from '@/data/gameProfiles';
import type { VersionEventKind, VersionEventList } from '@/data/versionEvents';
import type { RemoteState } from '@/hooks/useRemoteList';
import { ChevronDownIcon, ExternalLinkIcon, RefreshIcon } from '@/components/shared/Icons';
import { EASE_OUT, SPRING_SOFT, tabContent } from '@/lib/motion';
import { buildRows, monthDay, nowPosition, splitBannerName, versionStatus, weekTicks, type TimelineRow } from '@/utils/versionTimeline';
import styles from './VersionTimeline.module.css';

/** 活動常有十幾個，先顯示最急的幾個，其他展開再看 */
const COLLAPSED_ROWS = 6;

interface VersionTimelineProps {
  remote: RemoteState<VersionEventList>;
  profile: GameProfile;
  /** 抽卡角色的封面從攻略裡找 */
  guides: GameGuide[];
  now: number;
  onRetry: () => void;
}

/** 抽卡角色的頭像；沒有封面或圖片載入失敗時用名稱首字 */
function Portrait({ name, coverUrl }: { name: string; coverUrl?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={styles.portrait} aria-hidden="true">
      {coverUrl && !failed ? (
        <picture>
          <img src={coverUrl} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        </picture>
      ) : [...name][0]}
    </span>
  );
}

function RowCountdown({ row }: { row: TimelineRow }) {
  if (!row.countdown) return <span className={styles.countdown}><small>已結束</small></span>;
  // 官方還沒公布結束日，不能拿版本結束日來倒數
  if (row.endsLabel && row.phase === 'ongoing') return <span className={styles.countdown}><small>{row.endsLabel}</small></span>;
  return (
    <span className={styles.countdown}>
      <span><strong>{row.countdown.value}</strong> {row.countdown.unit}</span>
      <small>{row.phase === 'upcoming' ? `${monthDay(row.startsOn)} 開始` : `${monthDay(row.endsAt)} 結束`}</small>
    </span>
  );
}

/** 版本活動時間軸：整條軸是一個版本，每列是一個檔期，直線是今天 */
export default function VersionTimeline({ remote, profile, guides, now, onRetry }: VersionTimelineProps) {
  const [kind, setKind] = useState<VersionEventKind>('banner');
  const [expanded, setExpanded] = useState(false);
  const { list } = remote;
  const kinds: { value: VersionEventKind; label: string }[] = [
    { value: 'banner', label: profile.bannerLabel },
    { value: 'event', label: '活動' },
    { value: 'gift', label: '福利' },
  ];

  // ========== 還沒有資料 ==========

  if (!list) {
    return (
      <section className={styles.placeholder} aria-live="polite">
        <p>{remote.status === 'loading' ? '正在讀取官方的版本活動…' : '目前讀不到官方的版本活動'}</p>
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
  const coverOf = (character: string): string | undefined => (
    character ? guides.find((guide) => guide.characterName === character && guide.coverUrl)?.coverUrl : undefined
  );

  return (
    <section className={styles.section} aria-labelledby="version-heading">
      <header className={styles.header}>
        <div>
          <h2 id="version-heading" className={styles.heading}>{list.version}</h2>
          <p className={styles.source}>
            {monthDay(list.startsOn)} 到 {monthDay(list.endsAt)}，{versionStatus(list, now)}
            <a href={list.sourceUrl} target="_blank" rel="noopener noreferrer">{profile.eventSourceLabel} <ExternalLinkIcon size={14} /></a>
          </p>
        </div>
        <div className={styles.kinds} role="group" aria-label="檔期類型">
          {kinds.map((item) => (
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
        <p className={styles.warning} role="status">目前連不上官方公告，先顯示 {new Date(list.fetchedAt).toLocaleString('zh-TW')} 的內容。</p>
      )}

      <div className={styles.panel}>
        {/* 刻度與今天的直線只鋪在長條那一欄，不會穿過文字 */}
        <div className={styles.grid} aria-hidden="true">
          {weekTicks(list).map((tick) => (
            <span key={tick.key} className={styles.tick} style={{ left: `${tick.left}%` }}>{monthDay(tick.key)}</span>
          ))}
          {today !== null && (
            <m.span
              className={`${styles.today} ${today < 6 ? styles.todayStart : today > 94 ? styles.todayEnd : ''}`}
              style={{ left: `${today}%` }}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...EASE_OUT, delay: 0.35 }}
            >
              <span>今天</span>
            </m.span>
          )}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <m.ul key={kind} className={styles.rows} variants={tabContent} initial="hidden" animate="show" exit="exit">
            {visible.map((row, index) => {
              const { title, type } = kind === 'banner' ? splitBannerName(row.name) : { title: row.name, type: '' };
              return (
                <li key={`${row.name}-${row.startsOn}`} className={`${styles.row} ${styles[row.phase]}`}>
                  <span className={styles.label}>
                    {kind === 'banner' && <Portrait key={coverOf(row.featured)} name={row.featured || title} coverUrl={coverOf(row.featured)} />}
                    <span className={styles.text}>
                      <strong>{title}</strong>
                      {(row.featured || type) && (
                        <small>
                          {/* 分成兩段，放不下時從逗號後面換行，不會剩一個字掉到下一行 */}
                          {row.featured && <span>{row.featured}{type && '，'}</span>}
                          {type && <span>{type}</span>}
                        </small>
                      )}
                    </span>
                  </span>
                  <span className={styles.track} title={`${monthDay(row.startsOn)} 到 ${row.endsLabel ?? `${monthDay(row.endsAt)} ${row.endsAt.slice(11)}`}`}>
                    <m.span
                      className={styles.bar}
                      style={{ left: `${row.left}%`, width: `${row.width}%` }}
                      initial={{ clipPath: 'inset(0 100% 0 0 round 9px)' }}
                      animate={{ clipPath: 'inset(0 0% 0 0 round 9px)' }}
                      transition={{ duration: 0.6, delay: Math.min(index, 8) * 0.06, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {row.phase === 'ongoing' && <span className={styles.elapsed} style={{ width: `${row.elapsed}%` }} />}
                    </m.span>
                    {today !== null && <span className={styles.notch} style={{ left: `${today}%` }} />}
                  </span>
                  <RowCountdown row={row} />
                </li>
              );
            })}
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
