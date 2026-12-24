/**
 * 本機快取的加密金鑰
 *
 * 金鑰放在 IndexedDB，並設成不可匯出：程式只能拿它來加解密，讀不到金鑰本身的內容。
 * 這能擋住直接翻看或複製 localStorage 的人，但擋不住已經能操作這個瀏覽器、或在網站裡執行程式的人。
 */

const DATABASE_NAME = 'schedule-app-cache-key';
const STORE_NAME = 'keys';
const KEY_ID = 'collection-cache';

let keyPromise: Promise<CryptoKey> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE_NAME); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** 在同一個交易裡讀寫，完成後關閉資料庫 */
async function runTransaction(run: (store: IDBObjectStore) => void): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
      run(transaction.objectStore(STORE_NAME));
    });
  } finally {
    database.close();
  }
}

async function loadOrCreateKey(): Promise<CryptoKey> {
  // 交易期間不能等其他非同步工作，所以先產生好備用的金鑰
  let key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

  await runTransaction((store) => {
    const request = store.get(KEY_ID);
    request.onsuccess = () => {
      // 兩個分頁同時開啟時，後到的沿用先存好的那把，才解得開彼此的內容
      const existing: unknown = request.result;
      if (existing instanceof CryptoKey) key = existing;
      else store.put(key, KEY_ID);
    };
  });
  return key;
}

/** 取得金鑰；瀏覽器不支援（例如非 HTTPS 的區網網址）時會失敗，呼叫端就不使用快取 */
export function getCacheKey(): Promise<CryptoKey> {
  keyPromise ??= loadOrCreateKey().catch((error: unknown) => {
    keyPromise = null;
    throw error;
  });
  return keyPromise;
}

/** 登出時連金鑰一起丟掉，就算有人先前複製了快取也解不開 */
export async function deleteCacheKey(): Promise<void> {
  keyPromise = null;
  await runTransaction((store) => { store.delete(KEY_ID); });
}
