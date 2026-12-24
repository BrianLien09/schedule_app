/**
 * 集合訂閱的共用與快取
 *
 * 同一個集合全站只開一條即時連線，並依序提供三種資料：
 * 記憶體裡的最新內容 → localStorage 快取 → 雲端內容。
 * 換頁時連線會多留一下，來回切換就不用重新下載。
 */

import {
  clearCollectionCache,
  loadCollectionCache,
  readCollectionCache,
  removeCollectionCache,
  writeCollectionCache,
} from '@/services/collectionCache';

interface StoredDocument {
  id: string;
}

export interface SourceSnapshot {
  documents: StoredDocument[];
  /** true 代表雲端還沒確認，內容可能不完整 */
  fromCache: boolean;
  /** 文件內容有變；只有同步狀態改變時是 false */
  hasChanges: boolean;
}

/** 開啟真正的即時連線，回傳關閉函式 */
export type OpenSource = (
  onSnapshot: (snapshot: SourceSnapshot) => void,
  onError: (error: Error) => void,
) => () => void;

export interface SnapshotMeta {
  /** 雲端確認過的內容。會依資料自動寫回的邏輯一定要先檢查，否則會拿舊資料覆蓋新的 */
  confirmed: boolean;
}

export type SnapshotListener<T> = (documents: T[], meta: SnapshotMeta) => void;

interface Listener {
  onData: SnapshotListener<StoredDocument>;
  onError?: (error: Error) => void;
}

interface Entry {
  listeners: Set<Listener>;
  documents: StoredDocument[] | null;
  confirmed: boolean;
  close: () => void;
  lingerTimer: ReturnType<typeof setTimeout> | null;
}

/** 沒有畫面在用之後，連線再保留多久 */
export const LINGER_MS = 60_000;

const entries = new Map<string, Entry>();

/**
 * 雲端回應前，SDK 可能只給得出剛寫入的那幾筆。
 * 疊在快取上面，離線時才不會整頁資料消失、只剩新增的那筆。
 */
function overlay(base: StoredDocument[], updates: StoredDocument[]): StoredDocument[] {
  const updated = new Map(updates.map((document) => [document.id, document]));
  const merged = base.map((document) => {
    const next = updated.get(document.id);
    updated.delete(document.id);
    return next ?? document;
  });
  return [...merged, ...updated.values()];
}

function closeEntry(key: string, entry: Entry): void {
  if (entry.lingerTimer) clearTimeout(entry.lingerTimer);
  if (entries.get(key) === entry) entries.delete(key);
  entry.close();
}

function createEntry(key: string, open: OpenSource): Entry {
  const entry: Entry = {
    listeners: new Set(),
    documents: readCollectionCache<StoredDocument>(key),
    confirmed: false,
    close: () => {},
    lingerTimer: null,
  };
  entries.set(key, entry);

  const publish = (documents: StoredDocument[]): void => {
    entry.documents = documents;
    [...entry.listeners].forEach((listener) => listener.onData(documents, { confirmed: entry.confirmed }));
  };

  const handleSnapshot = ({ documents, fromCache, hasChanges }: SourceSnapshot): void => {
    if (entry.confirmed) {
      // 只有同步狀態變了就不通知，少掉整頁白重繪一次
      if (!hasChanges) return;
      publish(documents);
      if (!fromCache) writeCollectionCache(key, documents);
      return;
    }

    if (!fromCache) {
      entry.confirmed = true;
      publish(documents);
      writeCollectionCache(key, documents);
      return;
    }

    if (entry.documents === null) publish(documents);
    else if (hasChanges && documents.length > 0) publish(overlay(entry.documents, documents));
  };

  const handleError = (error: Error): void => {
    // 連線已經壞了，移出共用清單，下次進頁面才會重新連線
    if (entries.get(key) === entry) entries.delete(key);
    if ('code' in error && error.code === 'permission-denied') removeCollectionCache(key);
    [...entry.listeners].forEach((listener) => listener.onError?.(error));
  };

  try {
    entry.close = open(handleSnapshot, handleError);
  } catch (error) {
    entries.delete(key);
    throw error;
  }

  // 快取還在解密時先等一下；雲端已經回來或已登出就不用了
  if (entry.documents === null) {
    void loadCollectionCache().then(() => {
      const cached = readCollectionCache<StoredDocument>(key);
      if (!cached || entry.confirmed || entries.get(key) !== entry) return;
      publish(overlay(cached, entry.documents ?? []));
    });
  }
  return entry;
}

/**
 * 訂閱一個集合
 *
 * @param key - 集合路徑加查詢條件，相同的 key 會共用連線
 * @param open - 還沒有連線時用來開啟連線
 * @returns 取消訂閱的函式
 */
export function subscribeSharedSource<T>(
  key: string,
  open: OpenSource,
  onData: SnapshotListener<T>,
  onError?: (error: Error) => void,
): () => void {
  const entry = entries.get(key) ?? createEntry(key, open);
  if (entry.lingerTimer) {
    clearTimeout(entry.lingerTimer);
    entry.lingerTimer = null;
  }

  // 資料的實際型別由呼叫端指定的集合決定，這層只負責傳遞
  const listener: Listener = { onData: onData as SnapshotListener<unknown>, onError };
  entry.listeners.add(listener);
  if (entry.documents) listener.onData(entry.documents, { confirmed: entry.confirmed });

  return () => {
    if (!entry.listeners.delete(listener) || entry.listeners.size > 0) return;
    // 出錯或已登出的連線不在清單裡，直接關掉，不用保留
    if (entries.get(key) !== entry) {
      entry.close();
      return;
    }
    entry.lingerTimer = setTimeout(() => closeEntry(key, entry), LINGER_MS);
  };
}

/** 登出或換帳號：關閉所有連線並清掉快取 */
export function resetCollections(): void {
  [...entries].forEach(([key, entry]) => closeEntry(key, entry));
  clearCollectionCache();
}
