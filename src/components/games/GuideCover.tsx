'use client';

import { useState } from 'react';
import type { GameGuide } from '@/data/gameGuides';
import styles from './GuideCover.module.css';

/**
 * 攻略封面
 *
 * 靜態匯出沒有圖片最佳化伺服器，所以用原生 img 直接連原站的圖。
 * 對方換網址或擋外連時會壞掉，所以失敗時改用標題首字當封面，
 * 沒有圖的手動攻略與 Markdown 筆記也用同一種樣子。
 */
export default function GuideCover({ guide, eager = false }: { guide: GameGuide; eager?: boolean }) {
  const [failedUrl, setFailedUrl] = useState('');
  const showImage = guide.coverUrl && guide.coverUrl !== failedUrl;

  if (showImage) {
    return (
      <picture className={styles.cover}>
        <img
          src={guide.coverUrl}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(guide.coverUrl ?? '')}
        />
      </picture>
    );
  }

  const label = (guide.characterName || guide.title).replace(/^[【［\[「『].*?[】］\]」』]\s*/, '');
  return (
    <span className={`${styles.cover} ${styles.lettering}`} aria-hidden="true">
      <span className={styles.kind}>{guide.content ? '筆記' : guide.category}</span>
      <span className={styles.initial}>{[...label][0] ?? '攻'}</span>
    </span>
  );
}
