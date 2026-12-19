import type { Transition, Variants } from 'motion/react';

/**
 * 全站共用的動畫節奏
 *
 * 集中在這裡，各頁面的手感才會一致；之後想整體調快調慢也只改一個地方。
 */

/** 按壓、拖曳這種要跟手的互動 */
export const SPRING_SNAPPY: Transition = { type: 'spring', stiffness: 520, damping: 34, mass: 0.7 };

/** 卡片補位、滑塊移動這種比較柔和的位移 */
export const SPRING_SOFT: Transition = { type: 'spring', stiffness: 260, damping: 26 };

/** 一般進出場：減速曲線，跟 globals.css 的 --ease-out 同一條 */
export const EASE_OUT: Transition = { duration: 0.22, ease: [0.22, 1, 0.36, 1] };

/** 區塊依序淡入上升；子層用 staggerChildren 錯開，不用每個手動設 delay */
export const staggerContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};

export const riseIn: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: EASE_OUT },
};

/** 清單項目：新增時淡入，刪除時淡出並收合高度，其他項目用 layout 補位 */
export const listItem: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: EASE_OUT },
  exit: { opacity: 0, scale: 0.97, transition: { duration: 0.18 } },
};

/** 分頁內容交接：淡入淡出加小幅位移，不整張彈出 */
export const tabContent: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1] } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.14 } },
};
