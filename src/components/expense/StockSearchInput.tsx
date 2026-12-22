'use client';

import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { loadStockList } from '@/services/stockQuoteService';
import { searchStocks, type StockListEntry } from '@/utils/stocks';
import { EASE_OUT } from '@/lib/motion';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './StockSearchInput.module.css';

interface StockSearchInputProps {
  id: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  onChange: (value: string) => void;
  /** 從清單選了一檔：同時拿到代號與名稱 */
  onPick: (entry: StockListEntry) => void;
  /** 不要出現在建議裡的代號，例如關注清單已經加過的 */
  excludeSymbols?: Set<string>;
  /** 沒用方向鍵選時，Enter 直接選第一筆；加入關注用，表單裡的 Enter 要留給送出 */
  enterPicksFirst?: boolean;
}

type ListState = 'idle' | 'loading' | 'ready' | 'error';

const MARKET_LABEL = { tse: '上市', otc: '上櫃' } as const;

/**
 * 股票代號／名稱輸入框，打字時跳出符合的股票
 *
 * 代號欄跟名稱欄都用這個元件：不管從哪一格開始打，選了之後兩格都會一起填好。
 * 清單第一次聚焦才抓，沒有要新增持股的人不用多下載 50KB；抓失敗也只是沒有建議，照樣可以手動輸入。
 */
export default function StockSearchInput({ id, value, placeholder, disabled, onChange, onPick, excludeSymbols, enterPicksFirst = false }: StockSearchInputProps) {
  // ========== 狀態 ==========
  const [list, setList] = useState<StockListEntry[]>([]);
  const [listState, setListState] = useState<ListState>('idle');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listboxId = useId();

  const matches = useMemo(
    () => searchStocks(excludeSymbols ? list.filter(([symbol]) => !excludeSymbols.has(symbol)) : list, value),
    [list, value, excludeSymbols],
  );
  const showList = open && value.trim() !== '' && (matches.length > 0 || listState !== 'ready');

  // ========== 清單載入 ==========
  const ensureList = (): void => {
    if (listState === 'loading' || listState === 'ready') return;
    setListState('loading');
    loadStockList()
      .then((stocks) => {
        setList(stocks);
        setListState('ready');
      })
      .catch(() => setListState('error'));
  };

  // ========== 事件處理 ==========
  const pick = (entry: StockListEntry): void => {
    onPick(entry);
    setOpen(false);
    setActiveIndex(-1);
  };

  // 上下鍵移動、Enter 選取、Esc 收起，跟瀏覽器原生的 datalist 手感一致
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (!showList || matches.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? matches.length - 1 : index - 1));
    } else if (event.key === 'Enter' && (activeIndex >= 0 || enterPicksFirst)) {
      // 有選中建議時 Enter 是「選這檔」，不是送出整張表單
      event.preventDefault();
      pick(matches[Math.max(activeIndex, 0)]);
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
    }
  };

  // ========== 畫面 ==========
  return (
    <div className={styles.wrap}>
      <input
        id={id}
        className={formStyles.control}
        value={value}
        maxLength={20}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
        onFocus={() => {
          ensureList();
          setOpen(true);
        }}
        // 延遲收起：手機上點建議項目時，blur 會比 click 先發生，馬上收起就點不到了
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
      />

      <AnimatePresence>
        {showList && (
          <m.ul
            id={listboxId}
            className={styles.listbox}
            role="listbox"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={EASE_OUT}
          >
            {listState === 'loading' && <li className={styles.status}>正在載入股票清單…</li>}
            {listState === 'error' && <li className={styles.status}>股票清單載入失敗，可以直接手動輸入</li>}
            {matches.map((entry, index) => (
              <li
                key={entry[0]}
                id={`${listboxId}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={`${styles.option} ${index === activeIndex ? styles.optionActive : ''}`}
                // 用 pointerdown 而不是 click，搶在輸入框 blur 之前選到
                onPointerDown={(event) => {
                  event.preventDefault();
                  pick(entry);
                }}
                onPointerEnter={() => setActiveIndex(index)}
              >
                <span className={styles.symbol}>{entry[0]}</span>
                <span className={styles.name}>{entry[1]}</span>
                <span className={styles.market}>{MARKET_LABEL[entry[2]]}</span>
              </li>
            ))}
          </m.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
