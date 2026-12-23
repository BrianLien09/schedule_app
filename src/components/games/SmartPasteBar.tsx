'use client';

import { useEffect, useEffectEvent, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useToast } from '@/context/ToastContext';
import { ClipboardPasteIcon, PlusIcon } from '@/components/shared/Icons';
import { EASE_OUT, SPRING_SNAPPY } from '@/lib/motion';
import { detectPaste, markdownTitle, type PasteResult } from '@/utils/smartPaste';
import styles from './SmartPasteBar.module.css';

const KIND_LABELS: Record<Exclude<PasteResult['kind'], 'empty'>, string> = {
  taptap: 'TapTap 合集',
  'taptap-collection': 'TapTap 合集網址',
  codes: '兌換碼',
  link: '攻略網址',
  resonance: '共鳴碼',
  markdown: '攻略筆記',
};

const MAX_FILE_BYTES = 900_000;

interface SmartPasteBarProps {
  today: string;
  /** 有彈窗打開時暫停整頁貼上，避免在表單裡貼文字又跳出另一個視窗 */
  paused: boolean;
  onDetect: (result: PasteResult, raw: string) => void;
}

/**
 * 智慧貼上列
 *
 * 四種入口都走同一個判斷流程：按鈕讀剪貼簿、直接 Ctrl+V、手動輸入、拖曳或選取 .md 檔。
 */
export default function SmartPasteBar({ today, paused, onDetect }: SmartPasteBarProps) {
  const { toast } = useToast();
  const [text, setText] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const preview = detectPaste(text, today);

  // ========== 送出判斷 ==========

  const submit = (raw: string): void => {
    const result = detectPaste(raw, today);
    if (result.kind === 'empty') {
      toast.info('剪貼簿裡沒有文字');
      return;
    }
    setText('');
    onDetect(result, raw);
  };

  const pasteFromClipboard = async (): Promise<void> => {
    try {
      submit(await navigator.clipboard.readText());
    } catch {
      // 使用者拒絕權限，或手機用區網 http 開啟時沒有剪貼簿 API
      inputRef.current?.focus();
      toast.info('瀏覽器不允許讀取剪貼簿，請在輸入框直接貼上');
    }
  };

  const openFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    if (!/\.(md|markdown|txt)$/i.test(file.name)) {
      toast.warning('目前只支援 .md、.markdown、.txt 檔');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast.warning('檔案超過 900 KB，請拆成多篇');
      return;
    }
    const content = await file.text();
    if (!content.trim()) {
      toast.warning('這個檔案沒有內容');
      return;
    }
    // 檔案一定是筆記，不再猜類型；內文沒有標題時用檔名
    onDetect({ kind: 'markdown', title: markdownTitle(content, file.name.replace(/\.[^.]+$/, '')), content }, content);
  };

  // ========== 整頁貼上 ==========

  const handlePagePaste = useEffectEvent((event: globalThis.ClipboardEvent) => {
    const target = event.target;
    const isTyping = target instanceof HTMLElement && target.closest('input, textarea, [contenteditable="true"]');
    if (paused || isTyping) return;
    const raw = event.clipboardData?.getData('text') ?? '';
    if (raw.trim()) submit(raw);
  });

  useEffect(() => {
    const listener = (event: globalThis.ClipboardEvent): void => handlePagePaste(event);
    document.addEventListener('paste', listener);
    return () => document.removeEventListener('paste', listener);
  }, []);

  // ========== 輸入框事件 ==========

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault();
    if (text.trim()) submit(text);
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>): void => {
    // 單行輸入框會把換行吃掉，所以攔下來直接拿原始內容
    event.preventDefault();
    submit(event.clipboardData.getData('text'));
  };

  const handleDrop = (event: DragEvent): void => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void openFile(file);
    else submit(event.dataTransfer.getData('text'));
  };

  // ========== 畫面 ==========

  return (
    <form
      className={`${styles.bar} ${dragging ? styles.barDragging : ''}`}
      onSubmit={handleSubmit}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <m.button
        type="button"
        className={styles.fileButton}
        aria-label="選擇 Markdown 檔案"
        title="選擇 Markdown 檔案"
        whileHover={{ rotate: 90 }}
        whileTap={{ scale: 0.92 }}
        transition={SPRING_SNAPPY}
        onClick={() => fileRef.current?.click()}
      >
        <PlusIcon size={20} />
      </m.button>
      <input
        ref={fileRef}
        type="file"
        accept=".md,.markdown,.txt"
        hidden
        onChange={(event) => {
          void openFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />

      <input
        ref={inputRef}
        className={styles.input}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onPaste={handlePaste}
        placeholder={dragging ? '放開就會讀取檔案' : '貼上網址或任何文字…'}
        aria-label="貼上網址、兌換碼或攻略文字"
        autoComplete="off"
      />

      <AnimatePresence mode="wait" initial={false}>
        {preview.kind !== 'empty' && (
          <m.span
            key={preview.kind}
            className={styles.hint}
            aria-live="polite"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={EASE_OUT}
          >
            {KIND_LABELS[preview.kind]}
          </m.span>
        )}
      </AnimatePresence>

      <m.button
        type={text.trim() ? 'submit' : 'button'}
        className={styles.pasteButton}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.97 }}
        transition={SPRING_SNAPPY}
        onClick={text.trim() ? undefined : () => void pasteFromClipboard()}
      >
        <ClipboardPasteIcon size={20} />
        {text.trim() ? '新增' : <span>貼上<span className={styles.wideOnly}>剪貼簿</span></span>}
      </m.button>
    </form>
  );
}
