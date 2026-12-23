'use client';

import { memo, type Ref } from 'react';
import { m } from 'motion/react';
import type { GameGuide } from '@/data/gameGuides';
import { SPRING_SOFT } from '@/lib/motion';
import GuideCover from './GuideCover';
import styles from './GuideCard.module.css';

interface GuideCardProps {
  guide: GameGuide;
  /** 進場時用來錯開延遲 */
  index: number;
  onOpen: (guide: GameGuide) => void;
  ref?: Ref<HTMLLIElement>;
}

/** 標題是「角色｜狂想攻略」時，名字已經用大字顯示，只留後半段當副標 */
function cardSubtitle(guide: GameGuide): string {
  if (!guide.characterName) return guide.subtitle ?? '';
  const [, kind] = guide.title.split('｜');
  return kind ?? guide.title;
}

function GuideCard({ guide, index, onOpen, ref }: GuideCardProps) {
  return (
    <m.li
      ref={ref}
      layout="position"
      className={styles.item}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0, transition: { ...SPRING_SOFT, delay: Math.min(index, 11) * 0.03 } }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16 } }}
      transition={SPRING_SOFT}
    >
      <m.button
        type="button"
        className={styles.card}
        whileHover={{ y: -6 }}
        whileTap={{ scale: 0.98 }}
        transition={SPRING_SOFT}
        onClick={() => onOpen(guide)}
      >
        <GuideCover guide={guide} />
        <span className={styles.body}>
          <span className={styles.titleRow}>
            <strong className={styles.title}>{guide.characterName || guide.title}</strong>
            {guide.afflatus?.map((item) => <span key={item} className={styles.glyph}>{item}</span>)}
          </span>
          <span className={styles.subtitle}>{cardSubtitle(guide)}</span>
          {(guide.version || guide.roles?.length) && (
            <span className={styles.meta}>
              {[guide.version && `${guide.version} 版`, guide.roles?.slice(0, 2).join('、')].filter(Boolean).join('・')}
            </span>
          )}
        </span>
      </m.button>
    </m.li>
  );
}

export default memo(GuideCard);
