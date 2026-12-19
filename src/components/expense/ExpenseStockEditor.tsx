'use client';

import { useState, type FormEvent } from 'react';
import { NO_PAY_ACCOUNT_ID, type StockHolding, type StockHoldingInput } from '@/data/expenses';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField, EditorRow } from '@/components/shared/EditorForm';
import { OptionSelect, type OptionCardItem } from '@/components/shared/pickers/OptionPicker';
import { BankIcon, CloseIcon, WalletIcon } from '@/components/shared/Icons';
import StockSearchInput from '@/components/expense/StockSearchInput';
import { formatMoney, validateStockHolding } from '@/utils/expenses';
import { quoteTimeLabel, type StockListEntry } from '@/utils/stocks';
import { localDateKey } from '@/utils/agenda';
import { fetchQuotes } from '@/services/stockQuoteService';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './Expense.module.css';

/** 買進扣款可以選的帳戶：現金＋銀行、電子支付 */
export interface PayOption {
  id: string;
  label: string;
  /** 下拉選單第二行，放目前餘額 */
  meta: string;
  kind: 'cash' | 'bank' | 'wallet';
}

/**
 * 現金的帳戶 id 是空字串，但 OptionSelect 把空字串當成「沒選」，
 * 所以在選單裡換成這個代號，存檔前再換回來
 */
const CASH_OPTION = 'cash-account';

const PAY_ICONS = {
  cash: <WalletIcon size={18} />,
  bank: <BankIcon size={18} />,
  wallet: <WalletIcon size={18} />,
} as const;

interface ExpenseStockEditorProps {
  holding?: StockHolding;
  payOptions: PayOption[];
  /** 上次新增持股選的扣款帳戶，'none' 代表不扣款 */
  defaultPayFrom: string;
  canEdit: boolean;
  /**
   * payFrom：編輯時是 null；新增時是選的扣款帳戶（'none' 不扣款、'' 現金），
   * 不是 'none' 就同時記一筆「帳戶 → 股票交割」的轉帳，並記住這次的選擇當預設
   */
  onSave: (input: StockHoldingInput, existing: StockHolding | undefined, payFrom: string | null) => Promise<void>;
  onDelete: (holding: StockHolding) => Promise<boolean>;
  onClose: () => void;
}

/** 數字欄位只留數字與小數點，手機鍵盤貼上「1,000」也能正常解析 */
function numericText(value: string): string {
  return value.replace(/[^\d.]/g, '');
}

/** 抓報價的狀態：說明文字跟著變，讓人知道股價是自動帶的還是手動填的 */
type PriceFetch =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'done'; label: string }
  | { state: 'error'; message: string };

/**
 * 新增或編輯一檔股票
 *
 * 代號或名稱打幾個字就能從清單選，選了之後透過 stock-quote Worker 自動帶入最新股價；
 * 這裡存的股價是「Worker 連不上時的備用值」，平常庫存頁會直接用即時報價算損益。
 */
export default function ExpenseStockEditor({
  holding,
  payOptions,
  defaultPayFrom,
  canEdit,
  onSave,
  onDelete,
  onClose,
}: ExpenseStockEditorProps) {
  // ========== 表單狀態 ==========
  const [symbol, setSymbol] = useState(holding?.symbol ?? '');
  const [name, setName] = useState(holding?.name ?? '');
  const [shares, setShares] = useState(holding ? String(holding.shares) : '');
  const [avgCost, setAvgCost] = useState(holding ? String(holding.avgCost) : '');
  const [price, setPrice] = useState(holding ? String(holding.price) : '');
  const [note, setNote] = useState(holding?.note ?? '');
  // 只有新增持股時才問從哪扣款；編輯是改資料，不是又買了一次
  // 預選上次用的帳戶；那個帳戶已經刪掉就退回不扣款
  const [payFrom, setPayFrom] = useState(() => {
    if (!payOptions.some((option) => option.id === defaultPayFrom)) return NO_PAY_ACCOUNT_ID;
    return defaultPayFrom === '' ? CASH_OPTION : defaultPayFrom;
  });
  const [payOpen, setPayOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 報價帶入的日期；手動改股價就清掉，存檔時改記成今天
  const [priceDate, setPriceDate] = useState<string | null>(null);
  const [priceFetch, setPriceFetch] = useState<PriceFetch>({ state: 'idle' });

  // 即時算出市值與損益，輸入時就看得到結果，不用存了才知道
  const preview = Number(shares) > 0 && Number(price) > 0 && Number(avgCost) > 0
    ? {
      value: Math.round(Number(shares) * Number(price)),
      profit: Math.round(Number(shares) * (Number(price) - Number(avgCost))),
    }
    : null;

  // ========== 自動補全與抓股價 ==========
  const loadPrice = async (code: string): Promise<void> => {
    const target = code.trim().toUpperCase();
    if (!target) {
      setPriceFetch({ state: 'error', message: '先輸入股票代號' });
      return;
    }
    setPriceFetch({ state: 'loading' });
    try {
      const result = await fetchQuotes([target]);
      const quote = result.quotes[0];
      if (!quote) {
        setPriceFetch({ state: 'error', message: `查不到 ${target} 的報價，請確認代號或手動輸入` });
        return;
      }
      setPrice(String(quote.price));
      setPriceDate(quote.date || null);
      // 名稱還沒填（例如直接打代號沒選清單）就順便補上
      setName((current) => current.trim() || quote.name);
      setPriceFetch({ state: 'done', label: `已帶入 ${quoteTimeLabel(quote, result.marketOpen)} 的股價` });
      setError('');
    } catch {
      setPriceFetch({ state: 'error', message: '股價服務暫時連不上，請手動輸入目前股價' });
    }
  };

  const handlePick = ([code, stockName]: StockListEntry): void => {
    setSymbol(code);
    setName(stockName);
    setError('');
    // 新增時選了就直接抓價；編輯時股價可能是使用者刻意填的，交給「抓最新股價」按鈕
    if (!holding) void loadPrice(code);
  };

  // ========== 送出與刪除 ==========
  const submit = async (event: FormEvent<HTMLFormElement>, close: () => void): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const priceValue = Number(price);
    const input: StockHoldingInput = {
      symbol,
      name,
      shares: Number(shares),
      avgCost: Number(avgCost),
      price: priceValue,
      // 報價帶入的用報價日期；股價沒變就保留原本的日期，才不會只改備註就讓過期的股價看起來像新的
      priceUpdatedAt: priceDate
        ?? (holding && holding.price === priceValue ? holding.priceUpdatedAt : localDateKey(new Date())),
      note,
    };
    const failure = validateStockHolding(input);
    if (failure) {
      setError(failure);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(input, holding, holding ? null : payFrom === CASH_OPTION ? '' : payFrom);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (close: () => void): Promise<void> => {
    if (!holding || busy) return;
    setBusy(true);
    try {
      if (await onDelete(holding)) close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '刪除失敗');
    } finally {
      setBusy(false);
    }
  };

  const field = (
    id: string,
    value: string,
    onChange: (value: string) => void,
    placeholder: string,
    inputMode: 'text' | 'numeric' | 'decimal' = 'text',
  ) => (
    <input
      id={id}
      className={formStyles.control}
      value={value}
      inputMode={inputMode}
      maxLength={inputMode === 'text' ? 20 : 12}
      disabled={busy || !canEdit}
      placeholder={placeholder}
      onChange={(event) => {
        onChange(inputMode === 'text' ? event.target.value : numericText(event.target.value));
        setError('');
      }}
    />
  );

  // 股價欄下方的說明：抓價結果優先，其次是上次更新日期
  const priceHint = priceFetch.state === 'done'
    ? `${priceFetch.label}，之後打開股票頁會再抓一次`
    : priceFetch.state === 'error'
      ? priceFetch.message
      : holding
        ? `上次記錄：${holding.priceUpdatedAt}。打開股票頁會自動抓最新價，這裡是連不上報價時的備用值`
        : '選了股票會自動帶入最新股價';

  // ========== 扣款帳戶選單 ==========
  const payItems: OptionCardItem<string>[] = [
    {
      value: NO_PAY_ACCOUNT_ID,
      title: '不扣款，只登記庫存',
      meta: '已經持有很久、只是補登時用',
      icon: <CloseIcon size={18} />,
    },
    ...payOptions.map((option) => ({
      value: option.id === '' ? CASH_OPTION : option.id,
      title: option.label,
      meta: option.meta,
      icon: PAY_ICONS[option.kind],
    })),
  ];
  const costText = preview ? ` ${formatMoney(Math.round(Number(shares) * Number(avgCost)))}` : '';
  const payHint = payFrom === NO_PAY_ACCOUNT_ID
    ? '會記住這次的選擇，下次新增持股時自動選好。'
    : `會記一筆轉帳到「股票交割」扣掉成本${costText}，不算進本月支出；這個帳戶會記成下次的預設。`;

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={holding ? '編輯持股' : '新增持股'} maxWidth="520px">
      <ModalContent render={(requestClose) => (
        <form className={formStyles.form} onSubmit={(event) => { void submit(event, requestClose); }}>
          <EditorRow>
            <EditorField label="股票代號" htmlFor="stock-symbol" required>
              <StockSearchInput
                id="stock-symbol"
                value={symbol}
                placeholder="例如：2330"
                disabled={busy || !canEdit}
                onChange={(value) => {
                  setSymbol(value);
                  setError('');
                }}
                onPick={handlePick}
              />
            </EditorField>
            <EditorField label="名稱" htmlFor="stock-name" required>
              <StockSearchInput
                id="stock-name"
                value={name}
                placeholder="例如：台積電"
                disabled={busy || !canEdit}
                onChange={(value) => {
                  setName(value);
                  setError('');
                }}
                onPick={handlePick}
              />
            </EditorField>
          </EditorRow>

          <EditorRow>
            <EditorField label="持有股數" htmlFor="stock-shares" required hint="一張 = 1000 股，零股填實際股數">
              {field('stock-shares', shares, setShares, '例如：1000', 'numeric')}
            </EditorField>
            <EditorField label="每股平均成本" htmlFor="stock-cost" required hint="券商 App 庫存頁上的「成本均價」">
              {field('stock-cost', avgCost, setAvgCost, '例如：580.5', 'decimal')}
            </EditorField>
          </EditorRow>

          <EditorField label="目前股價" htmlFor="stock-price" required hint={priceHint}>
            <div className={styles.priceFetchRow}>
              {field('stock-price', price, (value) => {
                setPrice(value);
                setPriceDate(null);
                setPriceFetch({ state: 'idle' });
              }, '例如：1050', 'decimal')}
              <button
                type="button"
                className={`${styles.smallButton} ${styles.smallButtonMuted}`}
                disabled={busy || !canEdit || priceFetch.state === 'loading'}
                onClick={() => { void loadPrice(symbol); }}
              >
                {priceFetch.state === 'loading' ? '查詢中…' : '抓最新股價'}
              </button>
            </div>
          </EditorField>

          {preview && (
            <p className={formStyles.hint}>
              市值約 {formatMoney(preview.value)}，未實現損益 {formatMoney(preview.profit)}
            </p>
          )}

          {!holding && (
            <EditorField label="買進的錢從哪裡扣" hint={payHint}>
              <OptionSelect
                ariaLabel="買進的錢從哪裡扣"
                options={payItems}
                value={payFrom}
                placeholder="選擇扣款帳戶"
                icon={<BankIcon size={18} />}
                isOpen={payOpen}
                onOpenChange={setPayOpen}
                disabled={busy || !canEdit}
                onChange={setPayFrom}
              />
            </EditorField>
          )}

          <EditorField label="備註" htmlFor="stock-note">
            {field('stock-note', note, setNote, '選填，例如：定期定額、放在哪家券商')}
          </EditorField>

          {error && <p className={formStyles.error} role="alert">{error}</p>}

          <div className={formStyles.actions}>
            {holding && (
              <button
                type="button"
                className={`${formStyles.btn} ${formStyles.btnDanger}`}
                disabled={busy || !canEdit}
                onClick={() => { void remove(requestClose); }}
              >
                刪除
              </button>
            )}
            <button type="submit" className={`${formStyles.btn} ${formStyles.btnSave}`} disabled={busy || !canEdit}>
              {busy ? '儲存中…' : holding ? '儲存變更' : '新增持股'}
            </button>
          </div>
        </form>
      )} />
    </Modal>
  );
}
