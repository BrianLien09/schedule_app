/**
 * Firestore 集合的 localStorage 快取
 *
 * 只存「雲端確認過」的內容，下次開啟時先拿來顯示，等雲端回來再換成最新的。
 * 所有開發中的專案共用同一塊儲存空間，所以限制單筆大小，寫不進去也不能影響主流程。
 */

import { runWhenIdle } from '@/utils/idle';

const CACHE_PREFIX = 'schedule-app:data:v1:';

/** 單一集合的上限（字元數）。localStorage 全站約 5MB，太大的集合就只留在記憶體 */
const MAX_ENTRY_LENGTH = 400_000;

/** 等著寫入的內容；同一個集合短時間更新很多次時，只寫最後一次 */
const pendingWrites = new Map<string, unknown[]>();
let isFlushScheduled = false;
let isListeningForHide = false;

/**
 * 只有純 JSON 內容可以快取。
 * Firestore 的 Timestamp 之類物件轉成 JSON 就回不來了，讀出來會讓畫面出錯。
 */
function isPlainJson(value: unknown): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isPlainJson);
  if (typeof value !== 'object') return false;

  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.values(value).every(isPlainJson);
}

export function readCollectionCache<T>(key: string): T[] | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(CACHE_PREFIX + key) ?? 'null');
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

export function removeCollectionCache(key: string): void {
  pendingWrites.delete(key);
  try {
    window.localStorage.removeItem(CACHE_PREFIX + key);
  } catch {
    // 瀏覽器禁用儲存空間時本來就沒有東西可清
  }
}

function writeNow(key: string, documents: unknown[]): void {
  try {
    const serialized = isPlainJson(documents) ? JSON.stringify(documents) : null;
    if (serialized === null || serialized.length > MAX_ENTRY_LENGTH) {
      // 新內容存不了時連舊的一起清掉，免得下次開啟看到很久以前的資料
      removeCollectionCache(key);
      return;
    }
    window.localStorage.setItem(CACHE_PREFIX + key, serialized);
  } catch {
    removeCollectionCache(key);
  }
}

/** 把等待中的內容全部寫入 */
export function flushCollectionCache(): void {
  isFlushScheduled = false;
  const writes = [...pendingWrites];
  pendingWrites.clear();
  writes.forEach(([key, documents]) => writeNow(key, documents));
}

/** 排到瀏覽器有空時才寫，轉 JSON 才不會卡到動畫 */
export function writeCollectionCache(key: string, documents: unknown[]): void {
  pendingWrites.set(key, documents);

  // 手機切走 App 後可能直接被系統關掉，離開前要先寫完
  if (!isListeningForHide) {
    isListeningForHide = true;
    window.addEventListener('pagehide', flushCollectionCache);
  }

  if (isFlushScheduled) return;
  isFlushScheduled = true;
  runWhenIdle(flushCollectionCache);
}

/** 登出時清掉所有集合快取，下一個使用這台裝置的人才看不到前一位的資料 */
export function clearCollectionCache(): void {
  pendingWrites.clear();
  try {
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith(CACHE_PREFIX))
      .forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // 瀏覽器禁用儲存空間時本來就沒有東西可清
  }
}
