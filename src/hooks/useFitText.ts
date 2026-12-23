import { useLayoutEffect, useRef, type RefObject } from 'react';

/** 再小就不好辨認英數字了，這時寧可換行 */
const MIN_FONT_PX = 12;

/**
 * 文字放不下時縮小字級，維持在同一行
 *
 * 字母寬度差很多（W 和 I 差三倍），用字數估算不準，所以直接量實際寬度。
 * 元素本身要設定 white-space: nowrap，左右留白用 margin，量到的寬度才是文字可用的空間。
 */
export function useFitText<T extends HTMLElement>(text: string): RefObject<T | null> {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const fit = (): void => {
      // 先還原成樣式表的字級再量，視窗變寬時才會放大回來
      element.style.fontSize = '';
      element.style.whiteSpace = '';
      const { clientWidth, scrollWidth } = element;
      if (scrollWidth <= clientWidth) return;

      const base = parseFloat(getComputedStyle(element).fontSize);
      const size = Math.floor((base * clientWidth * 2) / scrollWidth) / 2;
      element.style.fontSize = `${Math.max(MIN_FONT_PX, size)}px`;
      if (size < MIN_FONT_PX) element.style.whiteSpace = 'normal';
    };

    // 縮小字級會改變高度，只在寬度真的變了才重算，避免一直觸發自己
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      fit();
    });

    fit();
    observer.observe(element);
    // 標題字體比畫面晚載入，換上後寬度不同，要再量一次
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [text]);

  return ref;
}
