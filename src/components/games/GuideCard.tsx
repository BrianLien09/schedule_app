'use client';

import { memo, type Ref } from 'react';
import { m } from 'motion/react';
import type { GameGuide } from '@/data/gameGuides';
import { ExternalLinkIcon } from '@/components/shared/Icons';
import { SPRING_SOFT } from '@/lib/motion';
import { resolveResonance } from '@/utils/resonance';
import GuideCover from './GuideCover';
import ResonanceCodes from './ResonanceCodes';
import styles from './GuideCard.module.css';

interface GuideCardProps {
  guide: GameGuide;
  /** 同一個遊戲的全部攻略，自己沒有共鳴碼時從同角色的攻略找 */
  guides: GameGuide[];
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

function GuideCard({ guide, guides, index, onOpen, ref }: GuideCardProps) {
  const resonance = resolveResonance(guide, guides);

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
      <m.article className={styles.card} whileHover={{ y: -6 }} transition={SPRING_SOFT}>
        {/* 封面與標題打開詳情；常用的複製和原文另外放按鈕，不用多點一層 */}
        <button type="button" className={styles.open} onClick={() => onOpen(guide)}>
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
        </button>
        {(resonance.codes.length > 0 || guide.url) && (
          <div className={styles.actions}>
            <ResonanceCodes {...resonance} />
            {guide.url && (
              <a className={styles.link} href={guide.url} target="_blank" rel="noopener noreferrer">
                開啟原文 <ExternalLinkIcon size={16} />
              </a>
            )}
          </div>
        )}
      </m.article>
    </m.li>
  );
}

export default memo(GuideCard);
