'use client';

import { useState, type FormEvent } from 'react';
import {
  HOLDINGS_GROUP_ID,
  UNGROUPED_ID,
  type StockWatch,
  type StockWatchGroup,
  type StockWatchInput,
} from '@/data/expenses';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField, EditorRow } from '@/components/shared/EditorForm';
import { PillGroup, type PillItem } from '@/components/shared/pickers/OptionPicker';
import StockSearchInput from '@/components/expense/StockSearchInput';
import { formatPrice, type StockQuote, type WatchItem } from '@/utils/stocks';
import formStyles from '@/components/shared/EditorForm.module.css';

interface StockWatchEditorProps {
  /** 要編輯的卡片；item.watch 是 null 代表持股還沒設過目標價，存檔時會新建一筆 */
  item: WatchItem;
  groups: StockWatchGroup[];
  /** 目前報價，用來在目標價欄提示現價 */
  quote: StockQuote | undefined;
  canEdit: boolean;
  onSave: (input: StockWatchInput, existing: StockWatch | null) => Promise<void>;
  onDelete: (watch: StockWatch) => Promise<boolean>;
  onClose: () => void;
}

/** PillGroup 的值用空字串不好辨識，未分組在選單裡先用這個代號，存檔再換回空字串 */
const UNGROUPED_PILL = 'ungrouped';

/** 只留數字與小數點，手機貼上「1,050」也能解析 */
function numericText(value: string): string {
  return value.replace(/[^\d.]/g, '');
}

/**
 * 編輯一檔關注股：目標價、群組、備註
 *
 * 新增走關注頁上方的搜尋框（選了就加入）；這裡處理編輯，
 * 以及「持股想設目標價」的情況（持股本來就在庫存組，第一次設定時才建立關注文件）。
 */
export default function StockWatchEditor({ item, groups, quote, canEdit, onSave, onDelete, onClose }: StockWatchEditorProps) {
  const existing = item.watch;

  // ========== 群組選項 ==========
  // 持股可以留在「庫存」；已經賣掉的持股，原本的庫存組改顯示成未分組
  const groupOptions: PillItem<string>[] = [
    ...(item.owned ? [{ value: HOLDINGS_GROUP_ID, label: '只放庫存' }] : []),
    ...groups.map((group) => ({ value: group.id, label: group.name })),
    { value: UNGROUPED_PILL, label: '未分組' },
  ];
  const initialGroup = (): string => {
    const current = existing?.groupId ?? (item.owned ? HOLDINGS_GROUP_ID : UNGROUPED_ID);
    if (current === HOLDINGS_GROUP_ID && !item.owned) return UNGROUPED_PILL;
    if (current !== HOLDINGS_GROUP_ID && !groups.some((group) => group.id === current)) return UNGROUPED_PILL;
    return current;
  };

  // ========== 表單狀態 ==========
  const [symbol, setSymbol] = useState(item.symbol);
  const [name, setName] = useState(item.name);
  const [groupId, setGroupId] = useState(initialGroup);
  const [target, setTarget] = useState(existing && existing.targetPrice > 0 ? String(existing.targetPrice) : '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // ========== 送出與移除 ==========
  const submit = async (event: FormEvent<HTMLFormElement>, close: () => void): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const targetPrice = target ? Number(target) : 0;
    if (!symbol.trim() || !name.trim()) {
      setError('請輸入股票代號與名稱');
      return;
    }
    if (!Number.isFinite(targetPrice) || targetPrice < 0) {
      setError('目標價請輸入數字，不設定就留空');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave({
        symbol,
        name,
        groupId: groupId === UNGROUPED_PILL ? UNGROUPED_ID : groupId,
        targetPrice,
        note,
      }, existing);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (close: () => void): Promise<void> => {
    if (!existing || busy) return;
    setBusy(true);
    try {
      if (await onDelete(existing)) close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '移除失敗');
    } finally {
      setBusy(false);
    }
  };

  // 持股的關注文件刪掉後還是會留在庫存組，按鈕寫「清除設定」比「移除關注」準確
  const removeLabel = existing?.groupId === HOLDINGS_GROUP_ID && item.owned ? '清除目標價' : '移除關注';

  // ========== 畫面 ==========
  return (
    <Modal
      isOpen
      onClose={() => { if (!busy) onClose(); }}
      title={existing ? '編輯關注' : `${item.name} 設定目標價`}
      maxWidth="480px"
    >
      <ModalContent render={(requestClose) => (
        <form className={formStyles.form} onSubmit={(event) => { void submit(event, requestClose); }}>
          {/* 持股的代號名稱跟著庫存，不在這裡改 */}
          {!item.owned && (
            <EditorRow>
              <EditorField label="股票代號" htmlFor="watch-symbol" required>
                <StockSearchInput
                  id="watch-symbol"
                  value={symbol}
                  placeholder="例如：2330"
                  disabled={busy || !canEdit}
                  onChange={setSymbol}
                  onPick={([code, stockName]) => {
                    setSymbol(code);
                    setName(stockName);
                  }}
                />
              </EditorField>
              <EditorField label="名稱" htmlFor="watch-name" required>
                <StockSearchInput
                  id="watch-name"
                  value={name}
                  placeholder="例如：台積電"
                  disabled={busy || !canEdit}
                  onChange={setName}
                  onPick={([code, stockName]) => {
                    setSymbol(code);
                    setName(stockName);
                  }}
                />
              </EditorField>
            </EditorRow>
          )}

          <EditorField
            label="群組"
            hint={item.owned ? '持股一定會出現在「庫存」；選其他群組的話，那個群組也會看到它' : undefined}
          >
            <PillGroup ariaLabel="群組" options={groupOptions} value={groupId} disabled={busy || !canEdit} onChange={setGroupId} />
          </EditorField>

          <EditorField
            label="買進目標價"
            htmlFor="watch-target"
            hint={quote
              ? `現價 ${formatPrice(quote.price)}，跌到目標價以下卡片會標「已到目標價」；不設定就留空`
              : '跌到目標價以下卡片會標「已到目標價」；不設定就留空'}
          >
            <input
              id="watch-target"
              className={formStyles.control}
              value={target}
              inputMode="decimal"
              maxLength={12}
              disabled={busy || !canEdit}
              placeholder="例如：950"
              onChange={(event) => {
                setTarget(numericText(event.target.value));
                setError('');
              }}
            />
          </EditorField>

          <EditorField label="備註" htmlFor="watch-note">
            <input
              id="watch-note"
              className={formStyles.control}
              value={note}
              maxLength={40}
              disabled={busy || !canEdit}
              placeholder="選填，例如：等法說會後再看"
              onChange={(event) => setNote(event.target.value)}
            />
          </EditorField>

          {error && <p className={formStyles.error} role="alert">{error}</p>}

          <div className={formStyles.actions}>
            {existing && (
              <button
                type="button"
                className={`${formStyles.btn} ${formStyles.btnDanger}`}
                disabled={busy || !canEdit}
                onClick={() => { void remove(requestClose); }}
              >
                {removeLabel}
              </button>
            )}
            <button type="submit" className={`${formStyles.btn} ${formStyles.btnSave}`} disabled={busy || !canEdit}>
              {busy ? '儲存中…' : existing ? '儲存變更' : '儲存'}
            </button>
          </div>
        </form>
      )} />
    </Modal>
  );
}
