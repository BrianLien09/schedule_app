'use client';

import { useRef, useState, type RefObject } from 'react';
import { m, useMotionValueEvent, useScroll, type MotionValue } from 'motion/react';
import { CalendarIcon } from '@/components/shared/Icons';
import { formatReleaseDate, type Release, type ReleaseLevel } from '@/utils/changelog';
import ReleaseCard from './ReleaseCard';
import styles from './Changelog.module.css';

const LEVEL_LABEL: Record<ReleaseLevel, string> = {
  major: '主要版本',
  minor: '小版本',
  patch: '修補版本',
};

/** 捲到才淡入上移，只播一次；往回捲時不再重播，不然會一直閃 */
const REVEAL = {
  initial: { opacity: 0, y: 32 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '0px 0px -8% 0px' },
  transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
} as const;

interface TimelineEntryProps {
  release: Release;
  isFirst: boolean;
  isLatest: boolean;
  progress: MotionValue<number>;
  railRef: RefObject<HTMLSpanElement | null>;
}

function TimelineEntry({ release, isFirst, isLatest, progress, railRef }: TimelineEntryProps) {
  const entryRef = useRef<HTMLLIElement>(null);
  // 第一個點就是軸線起點，一開始就亮著
  const [reached, setReached] = useState(isFirst);

  // 軸線起點和第一個圓點同高，所以填色長度可以直接跟項目的 offsetTop 比
  useMotionValueEvent(progress, 'change', (value) => {
    if (isFirst || !railRef.current || !entryRef.current) return;
    setReached(value * railRef.current.offsetHeight >= entryRef.current.offsetTop);
  });

  return (
    <li ref={entryRef} className={styles.entry} data-reached={reached}>
      {/* ========== 左側：圓點、版本與日期，桌面版會停在畫面上方 ========== */}
      <m.div className={styles.when} {...REVEAL}>
        <div className={styles.versionRow}>
          <span className={styles.dot} data-level={release.level} aria-hidden="true" />
          <span className={styles.version} data-level={release.level}>v{release.version}</span>
        </div>
        <time className={styles.date} dateTime={release.date}>
          <CalendarIcon size={16} />
          {formatReleaseDate(release.date)}
        </time>
        <div className={styles.badges}>
          <span className={styles.badge}>{LEVEL_LABEL[release.level]}</span>
          {isLatest && <span className={`${styles.badge} ${styles.badgeLatest}`}>最新版本</span>}
        </div>
      </m.div>

      {/* ========== 右側：更新內容 ========== */}
      <m.div className={styles.cardWrap} {...REVEAL}>
        <ReleaseCard release={release} />
      </m.div>
    </li>
  );
}

interface ReleaseTimelineProps {
  releases: Release[];
  latestVersion: string | undefined;
}

/** 版本時間軸：軸線隨捲動往下填色，經過的圓點會亮起來 */
export default function ReleaseTimeline({ releases, latestVersion }: ReleaseTimelineProps) {
  const railRef = useRef<HTMLSpanElement>(null);

  // 填色的前端大約落在畫面中下方，剛好是眼睛在看的位置；
  // 結尾放寬到 80%，捲到底時最後一個圓點才亮得到。
  // 卡片展開、載入更多會改變頁面高度，要開 trackContentSize 才會馬上重新量測，不然得等下次捲動
  const { scrollYProgress } = useScroll({
    target: railRef,
    offset: ['start 60%', 'end 80%'],
    trackContentSize: true,
  });

  return (
    <div className={styles.timeline}>
      <span ref={railRef} className={styles.rail} aria-hidden="true">
        <m.span className={styles.railFill} style={{ scaleY: scrollYProgress }} />
      </span>
      <ol className={styles.entries}>
        {releases.map((release, index) => (
          <TimelineEntry
            key={release.version}
            release={release}
            isFirst={index === 0}
            isLatest={release.version === latestVersion}
            progress={scrollYProgress}
            railRef={railRef}
          />
        ))}
      </ol>
    </div>
  );
}
