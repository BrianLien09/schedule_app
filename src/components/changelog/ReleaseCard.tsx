'use client';

import { useId, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { ChevronRightIcon } from '@/components/shared/Icons';
import { ITEM_TYPES, splitLead, type Release, type ReleaseLevel } from '@/utils/changelog';
import { EASE_OUT, SPRING_SNAPPY } from '@/lib/motion';
import { ITEM_TYPE_META } from './itemTypes';
import styles from './Changelog.module.css';

const LEVEL_LABEL: Record<ReleaseLevel, string> = {
  major: '主要版本',
  minor: '小版本',
  patch: '修補版本',
};

/** 合併過的版本可能有二十幾條，超過這個總數才收合，每一類先留前幾條 */
const COLLAPSE_OVER = 10;
const PREVIEW_PER_TYPE = 3;

function ItemText({ text }: { text: string }) {
  const { lead, body } = splitLead(text);
  if (!lead) return <>{body}</>;
  return <><strong>{lead}</strong>：{body}</>;
}

interface ReleaseCardProps {
  release: Release;
  isLatest: boolean;
}

/** 單一版本的內容：依分類分組的條列、可展開的提交紀錄 */
export default function ReleaseCard({ release, isLatest }: ReleaseCardProps) {
  const [showCommits, setShowCommits] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const commitsId = useId();
  const groups = ITEM_TYPES
    .map((type) => ({ type, items: release.items.filter((item) => item.type === type) }))
    .filter(({ items }) => items.length > 0);

  const previewCount = release.items.length > COLLAPSE_OVER ? PREVIEW_PER_TYPE : Infinity;
  const hiddenCount = groups.reduce((sum, { items }) => sum + Math.max(0, items.length - previewCount), 0);

  return (
    <article className={styles.card}>
      {/* ========== 標題與版本標籤：標題太長時標籤整組換到下一行 ========== */}
      <header className={styles.cardHeader}>
        <h2 className={styles.cardTitle}>{release.title}</h2>
        <div className={styles.badges}>
          <span className={styles.badge}>{LEVEL_LABEL[release.level]}</span>
          {isLatest && <span className={`${styles.badge} ${styles.badgeLatest}`}>最新版本</span>}
        </div>
      </header>

      {/* ========== 更新內容 ========== */}
      <div className={styles.groups}>
        {groups.map(({ type, items }) => {
          const { label, Icon } = ITEM_TYPE_META[type];
          return (
            <section key={type} className={styles.group} aria-label={label}>
              <span className={styles.typeTag} data-type={type}><Icon size={14} />{label}</span>
              <div>
                <ul className={styles.items}>
                  {items.slice(0, previewCount).map(({ text }) => <li key={text}><ItemText text={text} /></li>)}
                </ul>
                <AnimatePresence initial={false}>
                  {showAll && items.length > previewCount && (
                    <m.div
                      className={styles.collapsible}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={EASE_OUT}
                    >
                      <ul className={`${styles.items} ${styles.moreItems}`}>
                        {items.slice(previewCount).map(({ text }) => <li key={text}><ItemText text={text} /></li>)}
                      </ul>
                    </m.div>
                  )}
                </AnimatePresence>
              </div>
            </section>
          );
        })}
        {hiddenCount > 0 && (
          <button type="button" className={styles.showAll} aria-expanded={showAll} onClick={() => setShowAll((current) => !current)}>
            {showAll ? '收合' : `展開其餘 ${hiddenCount} 項更新`}
          </button>
        )}
      </div>

      {/* ========== 提交紀錄：給想看細節的人，平常收起來 ========== */}
      <div className={styles.commits}>
        <button
          type="button"
          className={styles.commitsToggle}
          aria-expanded={showCommits}
          aria-controls={commitsId}
          onClick={() => setShowCommits((current) => !current)}
        >
          <m.span className={styles.chevron} animate={{ rotate: showCommits ? 90 : 0 }} transition={SPRING_SNAPPY}>
            <ChevronRightIcon size={16} />
          </m.span>
          查看此版本納入的 {release.commits.length} 筆提交
        </button>
        <AnimatePresence initial={false}>
          {showCommits && (
            <m.div
              id={commitsId}
              className={styles.collapsible}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={EASE_OUT}
            >
              <ul className={styles.commitList}>
                {release.commits.map(({ hash, subject }) => (
                  <li key={hash}><code>{hash}</code><span>{subject}</span></li>
                ))}
              </ul>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </article>
  );
}
