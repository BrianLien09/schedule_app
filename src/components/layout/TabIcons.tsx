'use client';

import type { ReactNode } from 'react';
import { m } from 'motion/react';
import {
  TAB_CALC_KEY,
  TAB_CALC_SCREEN,
  TAB_CALENDAR_PAGE,
  TAB_CALENDAR_RING,
  TAB_CAP_TASSEL,
  TAB_CAP_TOSS,
  TAB_CASE_CARRY,
  TAB_MORE_TILE,
} from '@/lib/tabBarMotion';

/** idle 為靜止；play 播放一次專屬動畫，結束時的樣子與 idle 相同 */
export type TabIconState = 'idle' | 'play';

export interface TabIconProps {
  state?: TabIconState;
  onPlayed?: () => void;
}

interface IconFrameProps extends TabIconProps {
  children: ReactNode;
}

// 按鍵由左到右、由上到下，動畫才像真的在按數字
const CALC_KEYS = ['M8 14h.01', 'M12 14h.01', 'M16 14h.01', 'M8 18h.01', 'M12 18h.01', 'M16 18h.01'];

// 四個方塊各自往外的方向
const MORE_TILES: Array<{ x: number; y: number; direction: [number, number] }> = [
  { x: 4, y: 4, direction: [-1, -1] },
  { x: 14, y: 4, direction: [1, -1] },
  { x: 4, y: 14, direction: [-1, 1] },
  { x: 14, y: 14, direction: [1, 1] },
];

/**
 * 共用外框
 *
 * 線條跟 shared/Icons 的同名圖示一樣，拆開是為了讓各部位能分別動起來。
 * initial={false}：首次載入時直接顯示靜止畫面，不會自己播一次。
 */
function IconFrame({ state = 'idle', onPlayed, children }: IconFrameProps) {
  return (
    <m.svg
      width={22}
      height={22}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ overflow: 'visible' }}
      initial={false}
      animate={state}
      onAnimationComplete={(definition) => {
        if (definition === 'play') onPlayed?.();
      }}
    >
      {children}
    </m.svg>
  );
}

/** 首頁：日曆翻頁、掛環彈起 */
export function CalendarTabIcon(props: TabIconProps) {
  return (
    <IconFrame {...props}>
      <m.g variants={TAB_CALENDAR_PAGE} style={{ originY: 0 }}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M3 10h18" />
      </m.g>
      <m.path d="M8 2v4" variants={TAB_CALENDAR_RING} custom={0} />
      <m.path d="M16 2v4" variants={TAB_CALENDAR_RING} custom={1} />
    </IconFrame>
  );
}

/** 課表：學士帽拋起來再接住，帽穗跟著甩 */
export function SchoolTabIcon(props: TabIconProps) {
  return (
    <IconFrame {...props}>
      <m.g variants={TAB_CAP_TOSS} style={{ originY: 1 }}>
        <path d="M2 10l10-5 10 5-10 5z" />
        <path d="M6 12v5c3 3 9 3 12 0v-5" />
        <m.path d="M22 10v6" variants={TAB_CAP_TASSEL} style={{ originY: 0 }} />
      </m.g>
    </IconFrame>
  );
}

/** 班表：公事包提起來晃兩下 */
export function BriefcaseTabIcon(props: TabIconProps) {
  return (
    <IconFrame {...props}>
      <m.g variants={TAB_CASE_CARRY} style={{ originY: 0 }}>
        <rect x="2" y="7" width="20" height="14" rx="2" />
        <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
      </m.g>
    </IconFrame>
  );
}

/** 薪資：依序按下數字鍵，螢幕寫出結果 */
export function CalculatorTabIcon(props: TabIconProps) {
  return (
    <IconFrame {...props}>
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <m.path d="M8 6h8" variants={TAB_CALC_SCREEN} />
      {CALC_KEYS.map((d, index) => (
        <m.path key={d} d={d} variants={TAB_CALC_KEY} custom={index} />
      ))}
    </IconFrame>
  );
}

/** 更多：四個方塊散開再收回 */
export function MoreTabIcon(props: TabIconProps) {
  return (
    <IconFrame {...props}>
      {MORE_TILES.map(({ x, y, direction }) => (
        <m.rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width={6}
          height={6}
          rx={1.6}
          variants={TAB_MORE_TILE}
          custom={direction}
        />
      ))}
    </IconFrame>
  );
}
