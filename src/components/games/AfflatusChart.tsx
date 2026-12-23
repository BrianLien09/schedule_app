'use client';

import { m } from 'motion/react';
import type { Afflatus } from '@/data/gameGuides';
import { SPRING_SOFT } from '@/lib/motion';
import styles from './AfflatusChart.module.css';

interface AfflatusChartProps {
  counts: { afflatus: Afflatus; count: number }[];
  selected: Afflatus | null;
  onSelect: (afflatus: Afflatus | null) => void;
}

/** 靈感屬性分布：長條比的是角色數量，同時也是篩選按鈕，再點一次取消 */
export default function AfflatusChart({ counts, selected, onSelect }: AfflatusChartProps) {
  const max = Math.max(1, ...counts.map((item) => item.count));

  return (
    <figure className={styles.chart}>
      <figcaption className={styles.caption}>
        靈感屬性
        <span>各有幾位角色，點一下只看該屬性</span>
      </figcaption>
      <div className={styles.columns}>
        {counts.map(({ afflatus, count }) => {
          const active = selected === afflatus;
          return (
            <button
              key={afflatus}
              type="button"
              aria-pressed={active}
              aria-label={`${afflatus}屬性，${count} 位角色`}
              disabled={count === 0 && !active}
              className={`${styles.column} ${active ? styles.active : ''} ${selected && !active ? styles.dimmed : ''}`}
              onClick={() => onSelect(active ? null : afflatus)}
            >
              <span className={styles.glyph}>{afflatus}</span>
              <span className={styles.track}>
                <m.span
                  className={styles.bar}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: count / max }}
                  transition={SPRING_SOFT}
                />
              </span>
              <span className={styles.count}>{count}</span>
            </button>
          );
        })}
      </div>
    </figure>
  );
}
