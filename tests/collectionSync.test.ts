import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { clearCollectionCache, flushCollectionCache, readCollectionCache } from '../src/services/collectionCache';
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
Object.assign(globalThis, {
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

const seed = (key: string, items: Item[]): void => {
  localStorage.setItem(`schedule-app:data:v1:${key}`, JSON.stringify(items));
};

beforeEach(() => {
  resetCollections();
  clearCollectionCache();
});

// ========== 快取顯示 ==========

test('先同步給快取內容，雲端回來再換成最新的並寫回快取', () => {
  seed('a', [{ id: '1', name: '舊' }]);
  const source = createSource();
  const calls: Array<[Item[], boolean]> = [];
  subscribeSharedSource<Item>('a', source.open, (items, { confirmed }) => calls.push([items, confirmed]));

  assert.deepEqual(calls, [[[{ id: '1', name: '舊' }], false]]);
  source.send([{ id: '1', name: '新' }]);
  assert.deepEqual(calls[1], [[{ id: '1', name: '新' }], true]);
  flushCollectionCache();
  assert.deepEqual(readCollectionCache('a'), [{ id: '1', name: '新' }]);
});

test('離線時的空白回應不會蓋掉快取，剛新增的那筆會疊上去', () => {
  seed('a', [{ id: '1' }]);
  const source = createSource();
  const calls: Item[][] = [];
  subscribeSharedSource<Item>('a', source.open, (items) => calls.push(items));

  source.send([], true, false);
  assert.equal(calls.length, 1);
  source.send([{ id: '2' }], true);
  assert.deepEqual(calls.at(-1), [{ id: '1' }, { id: '2' }]);
  flushCollectionCache();
  assert.deepEqual(readCollectionCache('a'), [{ id: '1' }]);
});

test('雲端已刪空時以雲端為準', () => {
  seed('a', [{ id: '1' }]);
  const source = createSource();
  const calls: Item[][] = [];
  subscribeSharedSource<Item>('a', source.open, (items) => calls.push(items));
  source.send([], false, false);
  assert.deepEqual(calls.at(-1), []);
});

test('只有同步狀態改變時不重複通知', () => {
  const source = createSource();
  let count = 0;
  subscribeSharedSource<Item>('a', source.open, () => { count += 1; });
  source.send([{ id: '1' }]);
  source.send([{ id: '1' }], false, false);
  assert.equal(count, 1);
});

test('無法還原成原樣的內容與過大的集合不寫入快取', () => {
  const source = createSource();
  subscribeSharedSource<Item>('a', source.open, () => {});
  seed('a', [{ id: 'old' }]);
  source.send([{ id: '1', createdAt: new Date() } as Item]);
  flushCollectionCache();
  assert.equal(readCollectionCache('a'), null);

  source.send([{ id: '1', name: 'x'.repeat(500_000) }]);
  flushCollectionCache();
  assert.equal(readCollectionCache('a'), null);
});

// ========== 連線共用 ==========

test('相同集合共用連線，離開後保留一段時間才關閉', () => {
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

test('讀取失敗後重新訂閱會開新連線，權限被拒時清掉快取', () => {
  seed('a', [{ id: '1' }]);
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

test('登出時關閉連線並清掉快取，不影響其他專案的資料', () => {
  localStorage.setItem('other-project:key', 'keep');
  seed('b', [{ id: '1' }]);
  const source = createSource();
  subscribeSharedSource<Item>('a', source.open, () => {});
  source.send([{ id: '1' }]);
  resetCollections();
  flushCollectionCache();

  assert.equal(source.counts.closed, 1);
  assert.equal(readCollectionCache('a'), null);
  assert.equal(readCollectionCache('b'), null);
  assert.equal(localStorage.getItem('other-project:key'), 'keep');
});
