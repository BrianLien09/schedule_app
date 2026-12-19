'use client';

import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';

/**
 * 全站動畫設定
 *
 * - LazyMotion 依需求載入功能，元件改用 `m.*`，打包體積比整包 motion 小很多；
 *   用到 layout／layoutId（分頁滑塊、清單補位）所以選 domMax。
 * - reducedMotion="user"：系統開「減少動態效果」時自動停掉位移與縮放，只留透明度。
 */
export default function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
