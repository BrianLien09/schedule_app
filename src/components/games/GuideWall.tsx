'use client';

import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { GameGuide } from '@/data/gameGuides';
import Button from '@/components/shared/Button';
import { SearchIcon } from '@/components/shared/Icons';
import { SPRING_SOFT } from '@/lib/motion';
import {
  EMPTY_FILTER,
  countAfflatus,
  countCategories,
  filterGuides,
  listVersions,
  type CategoryFilter,
  type GuideFilter,
} from '@/utils/guideFilters';
import AfflatusChart from './AfflatusChart';
import GuideCard from './GuideCard';
import styles from './GuideWall.module.css';

/** 一次先畫 24 張，上百張封面同時載入在手機上會明顯卡頓 */
const PAGE_SIZE = 24;

interface GuideWallProps {
  guides: GameGuide[];
  onOpen: (guide: GameGuide) => void;
}

/** 攻略封面牆：分類、屬性、版本、關鍵字四種篩選可以同時使用 */
export default function GuideWall({ guides, onOpen }: GuideWallProps) {
  const [filter, setFilter] = useState<GuideFilter>(EMPTY_FILTER);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const changeFilter = (updates: Partial<GuideFilter>): void => {
    setFilter((current) => ({ ...current, ...updates }));
    setLimit(PAGE_SIZE);
  };

  // ========== 統計與篩選結果 ==========

  const tabs: { value: CategoryFilter; label: string; count: number }[] = [
    { value: 'all', label: '全部', count: guides.length },
    ...countCategories(guides).map(({ category, count }) => ({ value: category, label: category, count })),
  ];
  // 屬性圖跟著分類變動，但不受屬性自己影響，不然選了一個其他都會變成 0
  const afflatusCounts = countAfflatus(filterGuides(guides, { ...filter, afflatus: null }));
  const hasAfflatus = guides.some((guide) => guide.afflatus?.length);
  const versions = listVersions(guides);
  const matched = filterGuides(guides, filter);
  const isFiltered = Object.entries(EMPTY_FILTER).some(([key, value]) => filter[key as keyof GuideFilter] !== value);

  // ========== 畫面 ==========

  return (
    <section className={styles.section} aria-labelledby="guides-heading">
      <header className={styles.header}>
        <h2 id="guides-heading" className={styles.heading}>攻略</h2>
        <div className={styles.search}>
          <SearchIcon size={18} />
          <input
            type="search"
            value={filter.keyword}
            onChange={(event) => changeFilter({ keyword: event.target.value })}
            placeholder="搜尋角色、定位或標籤"
            aria-label="搜尋攻略"
          />
        </div>
        {versions.length > 0 && (
          <select
            className={styles.version}
            value={filter.version}
            onChange={(event) => changeFilter({ version: event.target.value })}
            aria-label="版本"
          >
            <option value="">全部版本</option>
            {versions.map((version) => <option key={version} value={version}>{version} 版</option>)}
          </select>
        )}
      </header>

      <div className={styles.tabs} role="group" aria-label="攻略分類">
        {tabs.map((tab) => {
          const active = filter.category === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              aria-pressed={active}
              className={`${styles.tab} ${active ? styles.tabActive : ''}`}
              onClick={() => changeFilter({ category: tab.value })}
            >
              {tab.label}
              <span className={styles.tabCount}>{tab.count}</span>
              {active && <m.span layoutId="guide-tab-line" className={styles.tabLine} transition={SPRING_SOFT} />}
            </button>
          );
        })}
      </div>

      {hasAfflatus && (
        <AfflatusChart counts={afflatusCounts} selected={filter.afflatus} onSelect={(afflatus) => changeFilter({ afflatus })} />
      )}

      {matched.length === 0 ? (
        <div className={styles.empty}>
          <p>{guides.length === 0 ? '這個遊戲還沒有攻略' : '沒有符合條件的攻略'}</p>
          {isFiltered && <Button variant="secondary" onClick={() => changeFilter(EMPTY_FILTER)}>清除篩選</Button>}
        </div>
      ) : (
        <>
          <p className={styles.resultCount} aria-live="polite">共 {matched.length} 篇</p>
          <ul className={styles.wall}>
            <AnimatePresence mode="popLayout" initial={false}>
              {matched.slice(0, limit).map((guide, index) => (
                <GuideCard key={guide.id} guide={guide} guides={guides} index={index % PAGE_SIZE} onOpen={onOpen} />
              ))}
            </AnimatePresence>
          </ul>
          {matched.length > limit && (
            <Button variant="secondary" className={styles.more} onClick={() => setLimit((value) => value + PAGE_SIZE)}>
              再看 {Math.min(PAGE_SIZE, matched.length - limit)} 篇
            </Button>
          )}
        </>
      )}
    </section>
  );
}
