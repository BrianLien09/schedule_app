'use client';

import { useState, type FormEvent } from 'react';
import type { StockHolding, StockHoldingInput } from '@/data/expenses';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField, EditorRow } from '@/components/shared/EditorForm';
import { formatMoney, validateStockHolding } from '@/utils/expenses';
import { localDateKey } from '@/utils/agenda';
import formStyles from '@/components/shared/EditorForm.module.css';

/** 買進扣款可以選的帳戶：現金＋銀行、電子支付 */
export interface PayOption {
  id: string;
  label: string;
}

interface ExpenseStockEditorProps {
  holding?: StockHolding;
  payOptions: PayOption[];
  canEdit: boolean;
  /** payFromId 不是 null 時，同時記一筆「帳戶 → 股票交割」的轉帳 */
  onSave: (input: StockHoldingInput, existing: StockHolding | undefined, payFromId: string | null) => Promise<void>;
  onDelete: (holding: StockHolding) => Promise<boolean>;
  onClose: () => void;
}

/** 數字欄位只留數字與小數點，手機鍵盤貼上「1,000」也能正常解析 */
function numericText(value: string): string {
  return value.replace(/[^\d.]/g, '');
}

/**
 * 新增或編輯一檔股票
 *
 * 股價沒有串即時報價（GitHub Pages 是純靜態網站，證交所 API 也不開放跨網域讀取），
 * 所以讓使用者手動更新；改了股價就自動把更新日期記成今天，不用多填一個欄位。
 */
export default function ExpenseStockEditor({ holding, payOptions, canEdit, onSave, onDelete, onClose }: ExpenseStockEditorProps) {
  // ========== 表單狀態 ==========
  const [symbol, setSymbol] = useState(holding?.symbol ?? '');
  const [name, setName] = useState(holding?.name ?? '');
  const [shares, setShares] = useState(holding ? String(holding.shares) : '');
  const [avgCost, setAvgCost] = useState(holding ? String(holding.avgCost) : '');
  const [price, setPrice] = useState(holding ? String(holding.price) : '');
  const [note, setNote] = useState(holding?.note ?? '');
  // 只有新增持股時才問從哪扣款；編輯是改資料，不是又買了一次
  const [payFrom, setPayFrom] = useState('none');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // 即時算出市值與損益，輸入時就看得到結果，不用存了才知道
  const preview = Number(shares) > 0 && Number(price) > 0 && Number(avgCost) > 0
    ? {
      value: Math.round(Number(shares) * Number(price)),
      profit: Math.round(Number(shares) * (Number(price) - Number(avgCost))),
    }
    : null;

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
      // 股價沒變就保留原本的日期，才不會只改備註就讓過期的股價看起來像新的
      priceUpdatedAt: holding && holding.price === priceValue ? holding.priceUpdatedAt : localDateKey(new Date()),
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
      await onSave(input, holding, holding || payFrom === 'none' ? null : payFrom);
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

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={holding ? '編輯持股' : '新增持股'} maxWidth="520px">
      <ModalContent render={(requestClose) => (
        <form className={formStyles.form} onSubmit={(event) => { void submit(event, requestClose); }}>
          <EditorRow>
            <EditorField label="股票代號" htmlFor="stock-symbol" required>
              {field('stock-symbol', symbol, setSymbol, '例如：2330')}
            </EditorField>
            <EditorField label="名稱" htmlFor="stock-name" required>
              {field('stock-name', name, setName, '例如：台積電')}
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

          <EditorField
            label="目前股價"
            htmlFor="stock-price"
            required
            hint={holding ? `上次更新：${holding.priceUpdatedAt}，改了股價會自動記成今天` : '之後回來改股價就能更新市值'}
          >
            {field('stock-price', price, setPrice, '例如：1050', 'decimal')}
          </EditorField>

          {preview && (
            <p className={formStyles.hint}>
              市值約 {formatMoney(preview.value)}，未實現損益 {formatMoney(preview.profit)}
            </p>
          )}

          {!holding && (
            <EditorField
              label="買進的錢從哪裡扣"
              htmlFor="stock-pay"
              hint={payFrom === 'none'
                ? '已經持有很久、只是補登庫存就不用選。'
                : `會記一筆轉帳到「股票交割」，扣掉成本 ${preview ? formatMoney(Math.round(Number(shares) * Number(avgCost))) : ''}，不算進本月支出。`}
            >
              <select
                id="stock-pay"
                className={`${formStyles.control} ${formStyles.select}`}
                value={payFrom}
                disabled={busy || !canEdit}
                onChange={(event) => setPayFrom(event.target.value)}
              >
                <option value="none">不扣款，只登記庫存</option>
                {payOptions.map((option) => (
                  <option key={option.id || 'cash'} value={option.id}>{option.label}</option>
                ))}
              </select>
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
