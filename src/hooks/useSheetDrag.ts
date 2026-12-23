import { useRef, type PointerEvent, type RefObject } from 'react';

/** 拖超過這個距離就算要關閉 */
const CLOSE_DISTANCE = 110;
/** 快速往下甩（px/ms）也算，不必真的拖那麼遠 */
const CLOSE_VELOCITY = 0.55;
/** 跟 Modal.module.css 改成底部抽屜的斷點一致 */
const SHEET_QUERY = '(max-width: 767px)';

interface SheetDragHandlers {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
}

/**
 * 底部抽屜往下拖曳關閉。
 *
 * 只綁在標題列上，內容區照常捲動。位移寫在 CSS 的 translate 屬性而不是 transform，
 * 因為進出場動畫佔用了 transform，兩者分開才不會互相蓋掉。
 */
export function useSheetDrag(sheetRef: RefObject<HTMLElement | null>, onClose: () => void): SheetDragHandlers {
  const dragRef = useRef<{ startY: number; startTime: number } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLElement>): void => {
    // 標題列上的關閉鈕、切換鈕要能正常點，不從那裡開始拖
    const onControl = event.target instanceof Element && event.target.closest('button, a, input, select');
    if (onControl || !event.isPrimary || !window.matchMedia(SHEET_QUERY).matches) return;

    dragRef.current = { startY: event.clientY, startTime: event.timeStamp };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (sheetRef.current) sheetRef.current.style.transition = 'none';
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>): void => {
    if (!dragRef.current || !sheetRef.current) return;
    // 只能往下拖，往上拉不動
    const distance = Math.max(0, event.clientY - dragRef.current.startY);
    sheetRef.current.style.translate = `0 ${distance}px`;
  };

  const finish = (event: PointerEvent<HTMLElement>, cancelled: boolean): void => {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    dragRef.current = null;
    if (!drag || !sheet) return;

    const distance = event.clientY - drag.startY;
    const velocity = distance / Math.max(1, event.timeStamp - drag.startTime);
    const shouldClose = !cancelled && (distance > CLOSE_DISTANCE || (distance > 24 && velocity > CLOSE_VELOCITY));

    if (shouldClose) {
      // 停在手指放開的位置，由離場動畫接著往下滑出去
      onClose();
      return;
    }
    sheet.style.transition = 'translate 240ms cubic-bezier(0.22, 1, 0.36, 1)';
    sheet.style.translate = '0 0';
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event) => finish(event, false),
    onPointerCancel: (event) => finish(event, true),
  };
}
