'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { MORE_LINKS, SALARY_LINK, findActiveTab } from '@/config/navigation';
import { useBackToClose } from '@/hooks/useBackToClose';
import { useDismissOnOutside } from '@/hooks/useDismissOnOutside';
import {
  FRAME_MS,
  GLOW_WIDTH,
  LENS_DURATION,
  lensStyles,
  restingLens,
  simulateLens,
  type LensPart,
  type LensState,
} from '@/lib/liquidLens';
import { EASE_OUT, SPRING_SNAPPY } from '@/lib/motion';
import { LIQUID_BOUNCE, LIQUID_BOUNCE_MS } from '@/lib/tabBarMotion';
import {
  BriefcaseTabIcon,
  CalculatorTabIcon,
  CalendarTabIcon,
  MoreTabIcon,
  SchoolTabIcon,
  type TabIconProps,
  type TabIconState,
} from './TabIcons';
import styles from './BottomNav.module.css';

interface TabItem {
  href: string;
  label: string;
  Icon: ComponentType<TabIconProps>;
}

/** 正在播放（或剛播完）的一段鏡片動作 */
interface LensRun {
  index: number;
  itemWidth: number;
  frames: LensState[];
  animations: Animation[];
}

/** 每天會用到的四頁一鍵直達；再多一格，小手機上就會擠到不好按 */
const TABS: TabItem[] = [
  { href: '/', label: '首頁', Icon: CalendarTabIcon },
  { href: '/schedule/school', label: '課表', Icon: SchoolTabIcon },
  { href: '/schedule/work', label: '班表', Icon: BriefcaseTabIcon },
  { href: SALARY_LINK.href, label: SALARY_LINK.shortLabel, Icon: CalculatorTabIcon },
];
const TAB_HREFS = TABS.map(({ href }) => href);

// 正常一兩格就會開始換頁；萬一瀏覽器一直沒回報動畫開始，最多等這麼久就直接換
const NAVIGATE_FALLBACK_MS = 250;

/** 查出這段動作現在播到哪一格，讓新的動作接著走 */
function currentLens(run: LensRun): LensState {
  const [animation] = run.animations;
  if (!animation || animation.playState === 'finished') return restingLens(run.index, run.itemWidth);
  const elapsed = Number(animation.currentTime ?? 0);
  return run.frames[Math.min(run.frames.length - 1, Math.round(elapsed / FRAME_MS))];
}

/** 分頁的圖示與文字；未選取與上色的圖層各畫一份 */
function TabFace({ item, iconState }: { item: TabItem; iconState?: TabIconState }) {
  return (
    <span className={styles.face}>
      <item.Icon state={iconState} />
      <span className={styles.label}>{item.label}</span>
    </span>
  );
}

/**
 * 手機底部分頁列（液態玻璃）
 *
 * 切換時底板會化成透明鏡片滑到新分頁，只有鏡片蓋住的地方才上色。
 * 鏡片與回彈都交給合成器播放（見 lib/liquidLens），換頁再忙動畫也不會停。
 * 記帳、資產、股票、遊戲收進右邊獨立的「更多」：它打開的是選單、不是頁面，
 * 放進同一排的話鏡片會滑過去卻停不住。
 * 顯示與否交給 CSS 媒體查詢，避免 JS 判斷造成首次渲染閃動。
 */
export default function BottomNav() {
  const { user } = useAuth();

  // 未登入時各頁都只顯示登入提示，不需要導覽
  return user ? <LiquidTabBar /> : null;
}

function LiquidTabBar() {
  // ========== 狀態 ==========
  const pathname = usePathname();
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();
  const wrapRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const lensRunRef = useRef<LensRun | null>(null);
  const cancelNavigateRef = useRef<(() => void) | null>(null);
  const [itemWidth, setItemWidth] = useState(0);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isMorePlaying, setIsMorePlaying] = useState(false);

  // 點下去就先移動鏡片，不等新頁面載入完；路由真的改變後再交還給 pathname 決定
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [lastPathname, setLastPathname] = useState(pathname);
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    setPendingHref(null);
    setIsMoreOpen(false);
  }

  const currentPath = pendingHref ?? pathname;
  const activeHref = findActiveTab(currentPath, TAB_HREFS);
  const activeIndex = activeHref ? TAB_HREFS.indexOf(activeHref) : -1;
  const isMoreActive = MORE_LINKS.some(({ href }) => currentPath.startsWith(href));
  const hasLens = activeIndex >= 0 && itemWidth > 0;

  // ========== 更多選單的關閉方式 ==========
  useDismissOnOutside(wrapRef, isMoreOpen, () => setIsMoreOpen(false));
  useBackToClose(isMoreOpen, () => setIsMoreOpen(false));

  // ========== 量測每格寬度 ==========
  // 轉向或切到桌面寬度（display: none）時會跟著更新
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(([entry]) => {
      setItemWidth(entry.contentRect.width / TABS.length);
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  // ========== 鏡片滑動 ==========
  // 切換分頁才播放動畫；首次載入、尺寸改變或減少動態效果時直接就定位
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const parts = Array.from(track.querySelectorAll<HTMLElement>('[data-lens]'));
    const previous = lensRunRef.current;

    // 切到「更多」裡的頁面：清掉位移，讓未選取的圖示完整顯示，鏡片由 CSS 淡出
    if (activeIndex < 0 || itemWidth === 0) {
      previous?.animations.forEach((animation) => animation.cancel());
      lensRunRef.current = null;
      parts
        .filter((part) => part.dataset.lens?.startsWith('base'))
        .forEach((part) => part.style.removeProperty('transform'));
      return;
    }

    const geometry = { itemWidth, trackWidth: itemWidth * TABS.length };
    const canAnimate = previous !== null && previous.itemWidth === itemWidth && !shouldReduceMotion;
    if (canAnimate && previous.index === activeIndex) return;

    // 先讀出目前位置再取消，順序反過來就會從終點開始滑
    const from = canAnimate ? currentLens(previous) : null;
    previous?.animations.forEach((animation) => animation.cancel());

    // 元素本身先放到終點，動畫蓋在上面播，播完自然接上
    const resting = lensStyles(restingLens(activeIndex, itemWidth), geometry);
    parts.forEach((part) => Object.assign(part.style, resting[part.dataset.lens as LensPart]));

    const frames = from ? simulateLens(from, activeIndex, itemWidth) : [];
    const styles = frames.map((frame) => lensStyles(frame, geometry));
    const animations = from
      ? parts.map((part) =>
          part.animate(
            styles.map((style) => ({ ...style[part.dataset.lens as LensPart] })),
            { duration: LENS_DURATION, easing: 'linear' },
          ),
        )
      : [];
    lensRunRef.current = { index: activeIndex, itemWidth, frames, animations };
  }, [activeIndex, itemWidth, shouldReduceMotion]);

  useEffect(() => () => cancelNavigateRef.current?.(), []);

  // ========== 事件 ==========
  // 從目前的大小接著彈，連續快點才不會每次都跳回原尺寸
  const playBounce = (element: HTMLElement | null): void => {
    if (!element || shouldReduceMotion) return;
    const { transform } = getComputedStyle(element);
    element.getAnimations().forEach((animation) => {
      if (animation.id === 'bounce') animation.cancel();
    });
    element.animate([{ transform, easing: 'ease-out' }, ...LIQUID_BOUNCE], { duration: LIQUID_BOUNCE_MS, id: 'bounce' });
  };

  /**
   * 先讓鏡片動起來，再換頁
   * 換頁一開始主執行緒就會被佔住，動畫如果還沒交給合成器，會卡到新頁面畫完才開始，
   * 所以等瀏覽器回報動畫已經開始（animation.ready）才呼叫 router。
   */
  const navigate = (href: string): void => {
    setPendingHref(href === pathname ? null : href);
    cancelNavigateRef.current?.();

    let isDone = false;
    const cancel = (): void => {
      isDone = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      cancelNavigateRef.current = null;
    };
    const go = (): void => {
      if (isDone) return;
      cancel();
      router.push(href);
    };
    const timer = window.setTimeout(go, NAVIGATE_FALLBACK_MS);
    const frame = window.requestAnimationFrame(() => {
      const animation = lensRunRef.current?.animations[0];
      if (animation?.playState === 'running') {
        // 又被點去別格時動畫會取消、ready 會失敗，那次換頁本來就不用做了
        animation.ready.then(go, () => undefined);
      } else {
        go();
      }
    });
    cancelNavigateRef.current = cancel;
  };

  const toggleMore = (): void => {
    setIsMoreOpen((open) => !open);
    setIsMorePlaying(!shouldReduceMotion);
    playBounce(moreRef.current);
  };

  // 圖示內部的線條只能由主執行緒畫，等新頁面出來再播，才不會播到一半凍住
  const isSettled = pendingHref === null;

  // ========== 畫面 ==========
  return (
    <nav ref={wrapRef} className={styles.wrap} aria-label="主要導覽">
      <AnimatePresence>
        {isMoreOpen && (
          <m.div
            key="more-menu"
            id="more-menu"
            className={`${styles.glass} ${styles.menu}`}
            // 寫成完整的 transform 字串，Motion 才會交給合成器播
            initial={{ opacity: 0, transform: shouldReduceMotion ? 'none' : 'translateY(14px) scale(0.86)' }}
            animate={{ opacity: 1, transform: shouldReduceMotion ? 'none' : 'translateY(0px) scale(1)' }}
            exit={{
              opacity: 0,
              transform: shouldReduceMotion ? 'none' : 'translateY(8px) scale(0.94)',
              transition: { duration: 0.14 },
            }}
            transition={SPRING_SNAPPY}
          >
            {MORE_LINKS.map(({ href, shortLabel, description, Icon }, index) => {
              const isActive = currentPath.startsWith(href);
              return (
                <m.div
                  key={href}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...EASE_OUT, delay: 0.03 * index }}
                  whileTap={{ scale: 0.96 }}
                >
                  <Link
                    href={href}
                    className={`${styles.menuItem} ${isActive ? styles.menuItemActive : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setIsMoreOpen(false)}
                    onNavigate={(event) => {
                      event.preventDefault();
                      navigate(href);
                    }}
                  >
                    <span className={styles.menuIcon}><Icon size={20} /></span>
                    <span className={styles.menuText}>
                      <strong>{shortLabel}</strong>
                      <span>{description}</span>
                    </span>
                  </Link>
                </m.div>
              );
            })}
          </m.div>
        )}
      </AnimatePresence>

      <div ref={barRef} className={`${styles.glass} ${styles.bar}`}>
        <div ref={trackRef} className={styles.track}>
          {/* 純視覺層：真正可點的連結疊在最上面，裁切才不會影響點擊範圍 */}
          <div aria-hidden="true" className={styles.visual}>
            {/* 鏡片經過時照亮附近的玻璃 */}
            <div data-lens="glow" className={styles.glow} style={{ width: GLOW_WIDTH }} />

            {/* 未選取的圖示：鏡片左邊一份、右邊一份，中間空出來才不會有殘影 */}
            {(['base-start', 'base-end'] as const).map((side) => (
              <div key={side} data-lens={side} className={`${styles.clip} ${side === 'base-end' ? styles.baseEnd : ''}`}>
                <div data-lens={`${side}-faces`} className={`${styles.faces} ${styles.facesBase}`}>
                  {TABS.map((item) => <TabFace key={item.href} item={item} />)}
                </div>
              </div>
            ))}

            {/* 鏡片：外層夾住左緣、內層夾住右緣，圓角也各管一邊 */}
            <div data-lens="lens-start" className={`${styles.clip} ${styles.lensStart} ${hasLens ? styles.lensVisible : ''}`}>
              <div data-lens="lens-end" className={`${styles.clip} ${styles.lensEnd}`}>
                <div data-lens="solid" className={styles.solid} />
                <div data-lens="lens-faces" className={`${styles.faces} ${styles.facesActive}`}>
                  {TABS.map((item, index) => (
                    <TabFace
                      key={item.href}
                      item={item}
                      iconState={index === activeIndex && isSettled && !shouldReduceMotion ? 'play' : 'idle'}
                    />
                  ))}
                </div>
                <div data-lens="rim-end" className={styles.rimEnd} />
              </div>
              <div data-lens="rim-start" className={styles.rimStart} />
            </div>
          </div>

          <div className={styles.links}>
            {TABS.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className={styles.link}
                aria-label={label}
                aria-current={activeHref === href ? 'page' : undefined}
                onClick={() => {
                  setIsMoreOpen(false);
                  playBounce(barRef.current);
                }}
                onNavigate={(event) => {
                  event.preventDefault();
                  navigate(href);
                }}
              />
            ))}
          </div>
        </div>
      </div>

      <button
        ref={moreRef}
        type="button"
        className={`${styles.glass} ${styles.more} ${isMoreActive || isMoreOpen ? styles.moreActive : ''}`}
        aria-expanded={isMoreOpen}
        aria-controls={isMoreOpen ? 'more-menu' : undefined}
        aria-label="更多頁面"
        onClick={toggleMore}
      >
        <MoreTabIcon state={isMorePlaying ? 'play' : 'idle'} onPlayed={() => setIsMorePlaying(false)} />
        <span className={styles.label}>更多</span>
      </button>
    </nav>
  );
}
