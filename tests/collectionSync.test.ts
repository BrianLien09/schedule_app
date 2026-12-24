import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { beforeEach, mock, test } from 'node:test';
import {
  CACHE_MAX_AGE_MS,
  CACHE_PREFIX,
  flushCollectionCache,
  readCollectionCache,
  writeCollectionCache,
} from '../src/services/collectionCache';
import {
  LINGER_MS,
  resetCollections,
  subscribeSharedSource,
  type OpenSource,
  type SourceSnapshot,
} from '../src/services/collectionSync';

// ========== 測試用的瀏覽器環境 ==========

class MemoryStorage {
  [key: string]: unknown;
  getItem(key: string): string | null { return Object.hasOwn(this, key) ? String(this[key]) : null; }
  setItem(key: string, value: string): void { this[key] = value; }
  removeItem(key: string): void { delete this[key]; }
}

const localStorage = new MemoryStorage();

/** 只模擬金鑰模組用到的 IndexedDB 功能，回呼一樣是非同步觸發 */
const savedKeys = new Map<string, unknown>();
const fakeStore = {
  get: (id: string) => {
    const request: { result: unknown; onsuccess: () => void } = { result: savedKeys.get(id), onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  },
  put: (value: unknown, id: string) => { savedKeys.set(id, value); },
  delete: (id: string) => { savedKeys.delete(id); },
};
const fakeDatabase = {
  close: () => {},
  transaction: () => {
    const transaction = { oncomplete: () => {}, objectStore: () => fakeStore };
    setImmediate(() => transaction.oncomplete());
    return transaction;
  },
};
const fakeIndexedDB = {
  open: () => {
    const request = { result: fakeDatabase, onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  },
};

Object.assign(globalThis, {
  indexedDB: fakeIndexedDB,
  document: { hidden: false, addEventListener: () => {} },
  window: {
    localStorage,
    addEventListener: () => {},
    requestIdleCallback: () => 0,
    cancelIdleCallback: () => {},
  },
});

interface Item { id: string; name?: string }

/** 假的即時連線，可以手動送資料、送錯誤，並記錄開關次數 */
function createSource() {
  let emit: (snapshot: SourceSnapshot) => void = () => {};
  let fail: (error: Error) => void = () => {};
  const counts = { opened: 0, closed: 0 };
  const open: OpenSource = (onSnapshot, onError) => {
    counts.opened += 1;
    emit = onSnapshot;
    fail = onError;
    return () => { counts.closed += 1; };
  };
  return {
    counts,
    open,
    send: (documents: Item[], fromCache = false, hasChanges = true) => emit({ documents, fromCache, hasChanges }),
    fail: (error: Error) => fail(error),
  };
}

const stored = (key: string): string | null => localStorage.getItem(CACHE_PREFIX + key);

/** 模擬重新開啟網站：模組狀態全新，但 localStorage 與 IndexedDB 裡的金鑰還在 */
const testRequire = createRequire(import.meta.url);
async function reopen(): Promise<typeof import('../src/services/collectionCache')> {
  for (const name of ['collectionCache', 'cacheKeyStore']) {
    delete testRequire.cache[testRequire.resolve(`../src/services/${name}.ts`)];
  }
  const cache = testRequire('../src/services/collectionCache.ts') as typeof import('../src/services/collectionCache');
  assert.notEqual(cache.readCollectionCache, readCollectionCache);
  await cache.loadCollectionCache();
  return cache;
}

/** 走正常流程存一份快取，連線則已關閉 */
async function seed(key: string, items: Item[]): Promise<void> {
  writeCollectionCache(key, items);
  await flushCollectionCache();
}

beforeEach(async () => {
  resetCollections();
  await new Promise((resolve) => { setTimeout(resolve, 5); });
});

// ========== 快取顯示 ==========

test('先同步給快取內容，雲端回來再換成最新的並寫回快取', async () => {
  await seed('a', [{ id: '1', name: '舊' }]);
  const source = createSource();
  const calls: Array<[Item[], boolean]> = [];
  subscribeSharedSource<Item>('a', source.open, (items, { confirmed }) => calls.push([items, confirmed]));

  assert.deepEqual(calls, [[[{ id: '1', name: '舊' }], false]]);
  source.send([{ id: '1', name: '新' }]);
  assert.deepEqual(calls[1], [[{ id: '1', name: '新' }], true]);
  await flushCollectionCache();
  assert.deepEqual(readCollectionCache('a'), [{ id: '1', name: '新' }]);
});

test('離線時的空白回應不會蓋掉快取，剛新增的那筆會疊上去', async () => {
  await seed('a', [{ id: '1' }]);
  const source = createSource();
  const calls: Item[][] = [];
  subscribeSharedSource<Item>('a', source.open, (items) => calls.push(items));

  source.send([], true, false);
  assert.equal(calls.length, 1);
  source.send([{ id: '2' }], true);
  assert.deepEqual(calls.at(-1), [{ id: '1' }, { id: '2' }]);
  await flushCollectionCache();
  assert.deepEqual(readCollectionCache('a'), [{ id: '1' }]);
});

test('雲端已刪空時以雲端為準', async () => {
  await seed('a', [{ id: '1' }]);
  const source = createSource();
  const calls: Item[][] = [];
  subscribeSharedSource<Item>('a', source.open, (items) => calls.push(items));
  source.send([], false, false);
  assert.deepEqual(calls.at(-1), []);
});

test('只有同步狀態改變時不重複通知', async () => {
  const source = createSource();
  let count = 0;
  subscribeSharedSource<Item>('a', source.open, () => { count += 1; });
  source.send([{ id: '1' }]);
  source.send([{ id: '1' }], false, false);
  assert.equal(count, 1);
});

test('無法還原成原樣的內容與過大的集合不寫入 localStorage', async () => {
  await seed('a', [{ id: 'old' }]);
  assert.ok(stored('a'));
  await seed('a', [{ id: '1', createdAt: new Date() } as Item]);
  assert.equal(stored('a'), null);

  await seed('a', [{ id: '1', name: 'x'.repeat(600_000) }]);
  assert.equal(stored('a'), null);
});

// ========== 加密與到期 ==========

test('localStorage 只有密文，重新開啟後能解回原本內容', async () => {
  const items = [{ id: '1', name: '薪資 9600' }];
  await seed('a', items);
  assert.doesNotMatch(stored('a') ?? '', /薪資|9600/);
  assert.deepEqual((await reopen()).readCollectionCache('a'), items);
});

test('被竄改、搬到別的集合或過期的快取會清掉', async () => {
  await seed('a', [{ id: '1' }]);
  const original = stored('a') ?? '';
  localStorage.setItem(`${CACHE_PREFIX}moved`, original);
  localStorage.setItem(`${CACHE_PREFIX}broken`, '[{"id":"1"}]');
  const entry = JSON.parse(original) as { savedAt: number };
  localStorage.setItem(`${CACHE_PREFIX}a`, JSON.stringify({ ...entry, savedAt: Date.now() - CACHE_MAX_AGE_MS }));

  const cache = await reopen();
  for (const key of ['a', 'moved', 'broken']) {
    assert.equal(cache.readCollectionCache(key), null);
    assert.equal(stored(key), null);
  }
});

test('登出後金鑰一併刪除，先前複製的密文解不開', async () => {
  await seed('a', [{ id: '1' }]);
  const copied = stored('a') ?? '';
  resetCollections();
  await new Promise((resolve) => { setTimeout(resolve, 5); });
  localStorage.setItem(`${CACHE_PREFIX}a`, copied);
  assert.equal((await reopen()).readCollectionCache('a'), null);
});

test('加密途中登出，不會再把資料寫回去', async () => {
  writeCollectionCache('a', [{ id: '1' }]);
  const writing = flushCollectionCache();
  resetCollections();
  await writing;
  assert.equal(stored('a'), null);
});

test('無法加密時不留下明文', async () => {
  Object.assign(globalThis, { indexedDB: undefined });
  try {
    await seed('a', [{ id: '1' }]);
    assert.equal(stored('a'), null);
  } finally {
    Object.assign(globalThis, { indexedDB: fakeIndexedDB });
  }
});

// ========== 連線共用 ==========

test('相同集合共用連線，離開後保留一段時間才關閉', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const source = createSource();
    const stopFirst = subscribeSharedSource<Item>('a', source.open, () => {});
    source.send([{ id: '1' }]);
    stopFirst();

    let received: Item[] = [];
    const stopSecond = subscribeSharedSource<Item>('a', source.open, (items) => { received = items; });
    assert.deepEqual(received, [{ id: '1' }]);
    assert.equal(source.counts.opened, 1);

    mock.timers.tick(LINGER_MS);
    assert.equal(source.counts.closed, 0);
    stopSecond();
    mock.timers.tick(LINGER_MS);
    assert.equal(source.counts.closed, 1);
  } finally {
    mock.timers.reset();
  }
});

test('讀取失敗後重新訂閱會開新連線，權限被拒時清掉快取', async () => {
  await seed('a', [{ id: '1' }]);
  const source = createSource();
  let failure: Error | null = null;
  const stop = subscribeSharedSource<Item>('a', source.open, () => {}, (error) => { failure = error; });
  source.fail(Object.assign(new Error('denied'), { code: 'permission-denied' }));

  assert.ok(failure);
  assert.equal(readCollectionCache('a'), null);
  stop();
  assert.equal(source.counts.closed, 1);
  subscribeSharedSource<Item>('a', source.open, () => {});
  assert.equal(source.counts.opened, 2);
});

test('登出時關閉連線並清掉快取，不影響其他專案的資料', async () => {
  localStorage.setItem('other-project:key', 'keep');
  await seed('b', [{ id: '1' }]);
  const source = createSource();
  subscribeSharedSource<Item>('a', source.open, () => {});
  source.send([{ id: '1' }]);
  resetCollections();
  await flushCollectionCache();

  assert.equal(source.counts.closed, 1);
  assert.equal(readCollectionCache('a'), null);
  assert.equal(readCollectionCache('b'), null);
  assert.equal(localStorage.getItem('other-project:key'), 'keep');
});
