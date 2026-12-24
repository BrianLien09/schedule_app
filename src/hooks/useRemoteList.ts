import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchGameSource } from '@/services/gameCodeService';

export type RemoteState<T> =
  | { status: 'loading'; list: T | null }
  | { status: 'ready'; list: T }
  | { status: 'error'; list: T | null };

const cacheKey = (path: string): string => `schedule-app:game-source:${path}`;

/** 上次成功的結果，抓取失敗時還有東西可看 */
function readCache<T>(path: string): T | null {
  try {
    const raw = window.localStorage.getItem(cacheKey(path));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCache<T>(path: string, list: T): void {
  try {
    window.localStorage.setItem(cacheKey(path), JSON.stringify(list));
  } catch {
    // 存不進去只是少了離線備份，不影響這次顯示
  }
}

/**
 * 讀取 Worker 整理好的外部資料（巴哈兌換碼、官網活動檔期）
 *
 * @param path Worker 路徑，例如 codes/reverse-1999；沒有來源的遊戲傳 undefined，state 會是 null
 */
export function useRemoteList<T>(path: string | undefined) {
  const [results, setResults] = useState<Record<string, RemoteState<T>>>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    const update = (next: RemoteState<T>): void => {
      if (!cancelled) setResults((current) => ({ ...current, [path]: next }));
    };

    fetchGameSource<T>(path)
      .then((list) => {
        writeCache(path, list);
        update({ status: 'ready', list });
      })
      .catch((error: unknown) => {
        console.warn(`${path} 讀取失敗`, error);
        update({ status: 'error', list: readCache<T>(path) });
      });
    return () => { cancelled = true; };
  }, [path, attempt]);

  const retry = useCallback(() => {
    if (path) setResults((current) => ({ ...current, [path]: { status: 'loading', list: current[path]?.list ?? null } }));
    setAttempt((value) => value + 1);
  }, [path]);

  // 還在抓的時候先顯示上次的結果，抓到新的再換掉
  const cachedList = useMemo(() => (path ? readCache<T>(path) : null), [path]);
  const state: RemoteState<T> | null = path ? (results[path] ?? { status: 'loading', list: cachedList }) : null;
  return { state, retry };
}
