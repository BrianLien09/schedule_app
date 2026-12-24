'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useBackToClose } from '@/hooks/useBackToClose';
import { useSheetDrag } from '@/hooks/useSheetDrag';
import styles from './Modal.module.css';

// 取 Modal.module.css 裡最長的離場時間（桌面 --modal-exit-duration），
// 手機版動畫較短會先播完，靠 fill-mode both 停在透明狀態等這個計時器
const MODAL_EXIT_DURATION = 280;

const ModalCloseContext = createContext<(() => void) | null>(null);

interface ModalProps {
  /** 控制 Modal 是否顯示 */
  isOpen: boolean;
  /** 關閉 Modal 的 callback */
  onClose: () => void;
  /** Modal 標題 */
  title: string;
  /** Modal 內容 */
  children: ReactNode;
  /** 是否播放彈出動畫；在同一位置切換內容（例如切換表單類型）時設為 false，改以內容淡入過渡 */
  animateIn?: boolean;
  /** 標題列右側（關閉鈕左邊）的額外控制項，例如類型切換 */
  headerExtra?: ReactNode;
  /** 自訂最大寬度（預設 500px） */
  maxWidth?: string;
  /** 額外的 className 給 dialog 容器 */
  className?: string;
}

/**
 * 統一 Modal 基礎元件
 *
 * 提供一致的 overlay、dialog、header、Esc 關閉、
 * 點擊外部關閉、body scroll lock 等行為。
 * 三個 Editor 元件皆使用此基礎元件。
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  headerExtra,
  animateIn = true,
  maxWidth = '500px',
  className,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const focusFrameRef = useRef<number | null>(null);
  const titleId = useId();
  const [isClosing, setIsClosing] = useState(false);
  const [isEnterReady, setIsEnterReady] = useState(false);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  // 關閉後把進場狀態歸零，下次打開才會重新等待再播動畫。
  // 用 render 期間比對前值的寫法，避免在 effect 裡同步 setState 多跑一輪渲染。
  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (!isOpen) setIsEnterReady(false);
  }

  // 剛掛載時表單渲染、effect 補資料、第一次繪製都擠在前幾格，主執行緒會卡住幾十毫秒。
  // 如果這時就開始播動畫，最順的前段會被吃掉，看起來像「一閃就到位」或直接卡頓，
  // 所以等兩個 animation frame（重活做完、畫面真的能更新）後才讓進場動畫開跑。
  useEffect(() => {
    if (!isOpen) return;

    let secondFrame: number | null = null;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => setIsEnterReady(true));
    });
    // 分頁在背景時瀏覽器會暫停 rAF，加一個計時器當保險，彈窗才不會一直停在透明
    const fallbackTimer = window.setTimeout(() => setIsEnterReady(true), 120);

    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame !== null) window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(fallbackTimer);
    };
  }, [isOpen]);

  // 切換內容（animateIn=false）時外框本來就在畫面上，不需要等待
  const isEnterPending = animateIn && !isEnterReady;

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const restoreFocus = useCallback(() => {
    const previousFocus = previousFocusRef.current;
    previousFocusRef.current = null;

    if (previousFocus && document.contains(previousFocus)) {
      // 關閉時頁面停在原本的捲動位置，不要為了還原焦點又跳一下
      previousFocus.focus({ preventScroll: true });
    }
  }, []);

  const requestClose = useCallback(() => {
    if (!isOpen || isClosing) return;

    clearCloseTimer();
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(false);
      restoreFocus();
      // 儲存中的表單會拒絕關閉，把拖曳留下的位移歸零，抽屜才會回到原位
      if (dialogRef.current) dialogRef.current.style.translate = '';
      onClose();
    }, MODAL_EXIT_DURATION);
  }, [clearCloseTimer, isClosing, isOpen, onClose, restoreFocus]);

  // 手機：返回鍵先關彈窗，標題列可以往下拖曳關閉
  useBackToClose(isOpen, requestClose);
  const dragHandlers = useSheetDrag(dialogRef, requestClose);

  // 開啟時保存觸發元素並把焦點移入 Modal；外部關閉時也還原焦點。
  useEffect(() => {
    if (!isOpen) {
      restoreFocus();
      return;
    }

    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    focusFrameRef.current = window.requestAnimationFrame(() => {
      // 這時手機抽屜還在畫面下方，一般的 focus() 會讓瀏覽器急著把它捲進來，
      // 捲動跟滑入動畫互相拉扯，看起來就是抽屜晃了好幾下
      closeButtonRef.current?.focus({ preventScroll: true });
      focusFrameRef.current = null;
    });

    return () => {
      if (focusFrameRef.current !== null) {
        window.cancelAnimationFrame(focusFrameRef.current);
        focusFrameRef.current = null;
      }
    };
  }, [isOpen, restoreFocus]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  // Esc 鍵關閉
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
        return;
      }

      // 焦點陷阱：Tab 只在 Modal 內循環，避免鍵盤使用者跑到被遮住的背景
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, requestClose]);

  // 開啟時鎖定 body 捲動
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className={[
        styles.overlay,
        animateIn ? '' : styles.overlayStatic,
        isEnterPending ? styles.overlayPending : '',
        isClosing ? styles.overlayClosing : '',
      ].join(' ')}
      onClick={requestClose}
    >
      <div
        ref={dialogRef}
        className={[
          'glass',
          styles.dialog,
          animateIn ? '' : styles.dialogSwap,
          isEnterPending ? styles.dialogPending : '',
          isClosing ? styles.dialogClosing : '',
          className || '',
        ].join(' ')}
        style={{ maxWidth }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className={styles.header} {...dragHandlers}>
          <h2 id={titleId} className={styles.title}>{title}</h2>
          <div className={styles.headerActions}>
            {headerExtra}
            <button
              ref={closeButtonRef}
              type="button"
              className={styles.closeButton}
              onClick={requestClose}
              aria-label="關閉"
            >
              ✕
            </button>
          </div>
        </div>
        <ModalCloseContext.Provider value={requestClose}>
          {children}
        </ModalCloseContext.Provider>
      </div>
    </div>,
    document.body
  );
}

interface ModalContentProps {
  render: (requestClose: () => void) => ReactNode;
}

/** 在 Modal 內容樹中取得具備離場動畫的關閉函式。 */
export function ModalContent({ render }: ModalContentProps) {
  const requestClose = useContext(ModalCloseContext);

  if (!requestClose) {
    throw new Error('ModalContent 必須放在 Modal 元件內');
  }

  return render(requestClose);
}
