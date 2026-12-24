/**
 * Firestore 集合的 localStorage 快取
 *
 * 只存「雲端確認過」的內容，下次開啟時先拿來顯示，等雲端回來再換成最新的。
 * 內容含薪資與記帳資料，所以一律加密後才寫入；無法加密時寧可不存，也不留明文。
 *
 * 所有開發中的專案共用同一塊儲存空間，所以限制單筆大小，寫不進去也不能影響主流程。
 */

import { deleteCacheKey, getCacheKey } from '@/services/cacheKeyStore';
import { runWhenIdle } from '@/utils/idle';

export const CACHE_PREFIX = 'schedule-app:data:v2:';

/** 太久沒開就不留在裝置上，也避免先看到很舊的內容 */
export const CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** 單一集合加密後的上限（字元數）。localStorage 全站約 5MB，太大的集合就只留在記憶體 */
const MAX_ENTRY_LENGTH = 500_000;

interface EncryptedEntry {
  savedAt: number;
  iv: string;
  data: string;
}

/** 解密後的內容；讀取都從這裡拿，畫面才不用等解密 */
const memory = new Map<string, unknown[]>();

/** 等著寫入的集合；短時間更新很多次時，只寫最後一次 */
const pendingKeys = new Set<string>();

let loadPromise: Promise<void> | null = null;
let isFlushScheduled = false;
let isListeningForHide = false;

/** 每次清空就加一，讓清空前開始的加解密知道結果已經作廢 */
let generation = 0;

// ========== 加密與格式 ==========

function toBase64(bytes: Uint8Array): string {
  // 分段轉換，一次塞太多參數會超過瀏覽器的上限
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => (
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0))
);

/** 把集合名稱一起納入驗證，密文被搬到別的集合時會解密失敗 */
const algorithm = (key: string, iv: Uint8Array<ArrayBuffer>): AesGcmParams => (
  { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(key) }
);

async function encrypt(key: string, documents: unknown[]): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const content = new TextEncoder().encode(JSON.stringify(documents));
  const encrypted = await crypto.subtle.encrypt(algorithm(key, iv), await getCacheKey(), content);
  const entry: EncryptedEntry = {
    savedAt: Date.now(),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(encrypted)),
  };
  return JSON.stringify(entry);
}

/** 過期、格式不對或解不開時回傳 null */
async function decrypt(key: string, stored: string): Promise<unknown[] | null> {
  try {
    const { savedAt, iv, data } = JSON.parse(stored) as EncryptedEntry;
    if (!(Date.now() - savedAt < CACHE_MAX_AGE_MS)) return null;

    const content = await crypto.subtle.decrypt(
      algorithm(key, fromBase64(iv)),
      await getCacheKey(),
      fromBase64(data),
    );
    const documents: unknown = JSON.parse(new TextDecoder().decode(content));
    return Array.isArray(documents) ? documents : null;
  } catch {
    return null;
  }
}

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

// ========== 讀取 ==========

function storedKeys(): string[] {
  try {
    return Object.keys(window.localStorage).filter((key) => key.startsWith(CACHE_PREFIX));
  } catch {
    return [];
  }
}

function removeStored(key: string): void {
  try {
    window.localStorage.removeItem(CACHE_PREFIX + key);
  } catch {
    // 瀏覽器禁用儲存空間時本來就沒有東西可清
  }
}

async function loadAll(): Promise<void> {
  const startedAt = generation;
  await Promise.all(storedKeys().map(async (storageKey) => {
    const key = storageKey.slice(CACHE_PREFIX.length);
    const stored = window.localStorage.getItem(storageKey);
    const documents = stored === null ? null : await decrypt(key, stored);

    // 解密途中已經登出，或雲端先回來了，就不要拿舊內容蓋過去
    if (generation !== startedAt || memory.has(key)) return;
    if (documents) memory.set(key, documents);
    else removeStored(key);
  }));
}

/** 把所有快取解密到記憶體；全站只做一次 */
export function loadCollectionCache(): Promise<void> {
  loadPromise ??= loadAll().catch(() => { /* 讀不到就當作沒有快取 */ });
  return loadPromise;
}

/** 讀取已解密的內容；還沒解密完或沒有快取時回傳 null */
export function readCollectionCache<T>(key: string): T[] | null {
  return (memory.get(key) as T[] | undefined) ?? null;
}

// ========== 寫入 ==========

async function persist(key: string): Promise<void> {
  const documents = memory.get(key);
  if (!documents) return;

  try {
    const serialized = isPlainJson(documents) ? await encrypt(key, documents) : null;
    // 加密途中內容又變了或已經登出，這份就作廢；新內容會自己再排一次
    if (memory.get(key) !== documents) return;
    if (serialized === null || serialized.length > MAX_ENTRY_LENGTH) {
      // 新內容存不了時連舊的一起清掉，免得下次開啟看到很久以前的資料
      removeStored(key);
      return;
    }
    window.localStorage.setItem(CACHE_PREFIX + key, serialized);
  } catch {
    removeStored(key);
  }
}

/** 把等待中的內容全部加密寫入 */
export async function flushCollectionCache(): Promise<void> {
  isFlushScheduled = false;
  const keys = [...pendingKeys];
  pendingKeys.clear();
  await Promise.all(keys.map(persist));
}

/** 排到瀏覽器有空時才寫，加密才不會卡到動畫 */
export function writeCollectionCache(key: string, documents: unknown[]): void {
  memory.set(key, documents);
  pendingKeys.add(key);

  // 切到背景時就先寫；等到頁面關閉才加密會來不及
  if (!isListeningForHide) {
    isListeningForHide = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void flushCollectionCache();
    });
  }

  if (isFlushScheduled) return;
  isFlushScheduled = true;
  runWhenIdle(() => { void flushCollectionCache(); });
}

// ========== 清除 ==========

export function removeCollectionCache(key: string): void {
  memory.delete(key);
  pendingKeys.delete(key);
  removeStored(key);
}

/** 登出時清掉所有快取與金鑰，下一個使用這台裝置的人才看不到前一位的資料 */
export function clearCollectionCache(): void {
  generation += 1;
  memory.clear();
  pendingKeys.clear();
  storedKeys().forEach((key) => removeStored(key.slice(CACHE_PREFIX.length)));
  deleteCacheKey().catch(() => { /* 不支援 IndexedDB 時本來就沒有金鑰 */ });
}

// 程式一載入就開始解密，畫面要資料時多半已經準備好
if (typeof window !== 'undefined') void loadCollectionCache();
