import type { Variants } from 'motion/react';

/**
 * 點擊時整塊玻璃的回彈：迅速鼓起 → 縮過頭一點點 → 還原
 *
 * 用固定影格而不是彈簧，是因為鼓起要快、收縮要慢，單一彈簧做不出這種不對稱。
 * 用瀏覽器原生的影格格式，才能交給合成器播，換頁時不會跟著卡住。
 */
export const LIQUID_BOUNCE: Keyframe[] = [
  { transform: 'scale(1.018)', offset: 0.24, easing: 'ease-in-out' },
  { transform: 'scale(1)', offset: 0.52, easing: 'ease-out' },
  { transform: 'scale(0.995)', offset: 0.7, easing: 'ease-in-out' },
  { transform: 'scale(1)', offset: 1 },
];
export const LIQUID_BOUNCE_MS = 460;

/**
 * 分頁圖示的專屬動畫：依圖示本身會怎麼動來設計，不共用同一套縮放旋轉。
 * play 的最後一格都要等於 idle，切走時才不會跳一下。
 * 延遲是為了等鏡片大致滑到定位，太早播會被鏡片邊緣切掉。
 */
const TAB_ICON_DELAY = 0.18;

// ===== 首頁日曆：以上緣為軸往下翻一頁，掛環跟著彈 =====
export const TAB_CALENDAR_PAGE: Variants = {
  idle: { scaleY: 1 },
  play: {
    scaleY: [1, 0.78, 1.08, 1],
    transition: { delay: TAB_ICON_DELAY, duration: 0.45, ease: 'easeOut' },
  },
};
export const TAB_CALENDAR_RING: Variants = {
  idle: { y: 0 },
  play: (index: number) => ({
    y: [0, -3, 0.6, 0],
    transition: { delay: TAB_ICON_DELAY + index * 0.07, duration: 0.4, ease: 'easeOut' },
  }),
};

// ===== 課表學士帽：像畢業典禮一樣拋起來再接住，帽穗慢半拍甩動 =====
export const TAB_CAP_TOSS: Variants = {
  idle: { y: 0, rotate: 0, scaleY: 1 },
  play: {
    y: [0, 1, -6, 0, 0, 0],
    rotate: [0, 0, -14, 6, 0, 0],
    scaleY: [1, 0.86, 1.04, 0.88, 1.04, 1],
    transition: {
      delay: TAB_ICON_DELAY,
      duration: 0.75,
      times: [0, 0.16, 0.42, 0.66, 0.84, 1],
      ease: ['easeOut', 'easeOut', 'easeIn', 'easeOut', 'easeOut'],
    },
  },
};
export const TAB_CAP_TASSEL: Variants = {
  idle: { rotate: 0 },
  play: {
    rotate: [0, 28, -22, 12, -5, 0],
    transition: { delay: TAB_ICON_DELAY + 0.1, duration: 0.8, ease: 'easeInOut' },
  },
};

// ===== 班表公事包：被提起來前後晃兩下，再放回桌上 =====
export const TAB_CASE_CARRY: Variants = {
  idle: { y: 0, rotate: 0 },
  play: {
    y: [0, -3, -3, -3, 0.8, 0],
    rotate: [0, -10, 9, -5, 0, 0],
    transition: { delay: TAB_ICON_DELAY, duration: 0.8, times: [0, 0.2, 0.45, 0.66, 0.86, 1], ease: 'easeInOut' },
  },
};

// ===== 薪資計算機：按鍵依序按下，最後螢幕那條線重新寫出結果 =====
export const TAB_CALC_KEY: Variants = {
  idle: { scale: 1, opacity: 1 },
  play: (index: number) => ({
    scale: [1, 2, 1],
    opacity: [1, 0.55, 1],
    transition: { delay: TAB_ICON_DELAY + index * 0.06, duration: 0.24, ease: 'easeOut' },
  }),
};
export const TAB_CALC_SCREEN: Variants = {
  idle: { pathLength: 1 },
  play: {
    pathLength: [1, 0, 0, 1],
    transition: { delay: TAB_ICON_DELAY, duration: 0.72, times: [0, 0.12, 0.55, 1], ease: 'easeOut' },
  },
};

// ===== 更多：四個方塊往外散開再收回；不經過鏡片，所以立刻開始 =====
export const TAB_MORE_TILE: Variants = {
  idle: { x: 0, y: 0, scale: 1 },
  play: ([x, y]: [number, number]) => ({
    x: [0, x * 2.4, x * -0.6, 0],
    y: [0, y * 2.4, y * -0.6, 0],
    scale: [1, 0.82, 1.08, 1],
    transition: { duration: 0.5, ease: 'easeOut' },
  }),
};
